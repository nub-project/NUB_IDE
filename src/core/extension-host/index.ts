import type { Contributions, Extension } from "../extensions";
import { t } from "../i18n";
import { parseKey, type Keybinding } from "../keybindings";
import { extensionSections, valueOf } from "../settings";
import runtime from "./runtime.js?raw";

export interface Position {
  line: number;
  column: number;
}

export interface TextEdit {
  start: Position;
  end: Position;
  text: string;
}

export interface EditorState {
  /** Which document this is, and which of its texts: an edit must name both. */
  document: number;
  version: number;
  path: string | undefined;
  language: string;
  /** With LF line endings. */
  text: string;
  selection: { start: Position; end: Position };
}

export interface StatusItem {
  extension: string;
  folder: string;
  text: string;
  tooltip: string | undefined;
  command: string | undefined;
}

export interface Worker {
  post(message: unknown): void;
  terminate(): void;
}

export interface Host {
  read(path: string): Promise<string>;
  spawn(script: string, receive: (message: unknown) => void, fail: (why: string) => void): Worker;
  message(extension: string, text: string): void;
  /** Settles with nothing when dismissed, and when `signal` aborts. */
  pick(items: string[], placeholder: string, signal: AbortSignal): Promise<string | undefined>;
  editor(): EditorState | undefined;
  /** Throws when the document is no longer the active one with that text. */
  edit(document: number, version: number, edits: TextEdit[]): void;
  settings(): Record<string, unknown>;
  status(items: StatusItem[]): void;
  report(problem: string): void;
}

const PING_EVERY = 3000;
const MAX_UNANSWERED = 2;
// Between two replies to a ping; more than this is a loop that would freeze the editor.
const MAX_MESSAGES = 500;

interface Running {
  worker: Worker;
  abort: AbortController;
  timer: ReturnType<typeof setInterval>;
  ready: boolean;
  unanswered: number;
  messages: number;
  status: StatusItem | undefined;
}

interface Entry {
  extension: Extension;
  key: string;
  running?: Promise<Running | undefined>;
  alive?: Running;
}

const nameOf = ({ displayName, name }: Extension) => displayName ?? name;

const commandsOf = (extension: Extension) =>
  (extension.contributes?.commands ?? []).map(({ command }) => command);

type Fields = Record<string, unknown>;

const fields = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};

const invalid = (): never => {
  throw new Error("invalid argument");
};

const text = (value: unknown, limit = Infinity) =>
  typeof value === "string" ? value.slice(0, limit) : invalid();

function position(value: unknown): Position {
  const { line, column } = fields(value);
  const counts = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;
  return counts(line) && counts(column) ? { line, column } : invalid();
}

const list = (value: unknown, limit: number): unknown[] =>
  Array.isArray(value) && value.length <= limit ? value : invalid();

/** Runs the `main` of every extension that has one, each in a worker of its own. */
export function createExtensionHost(host: Host) {
  const entries = new Map<string, Entry>();

  const showStatus = () =>
    host.status([...entries.values()].flatMap((entry) => entry.alive?.status ?? []));

  function stop(entry: Entry): void {
    const { alive } = entry;
    delete entry.alive;
    delete entry.running;
    if (!alive) return;
    clearInterval(alive.timer);
    alive.worker.terminate();
    alive.abort.abort();
    showStatus();
  }

  const failure = (entry: Entry, reason: string) =>
    host.report(t("extension.failed", { name: nameOf(entry.extension), reason }));

  /** Counts what a worker sends unasked, and ends one that does not pause. */
  function flooded(entry: Entry, running: Running): boolean {
    if (++running.messages <= MAX_MESSAGES) return false;
    stop(entry);
    host.report(t("extension.flooding", { name: nameOf(entry.extension) }));
    return true;
  }

  function answer(entry: Entry, running: Running, method: unknown, params: Fields): unknown {
    const { extension } = entry;
    switch (method) {
      case "message":
        return host.message(nameOf(extension), text(params.text, 2000));
      case "pick": {
        const items = list(params.items, 5000).map((item) => text(item, 500));
        const placeholder =
          params.placeholder === undefined ? nameOf(extension) : text(params.placeholder, 200);
        return host.pick(items, placeholder, running.abort.signal);
      }
      case "status": {
        const item = params.item === undefined ? undefined : fields(params.item);
        const command = item?.command === undefined ? undefined : text(item.command);
        // A click must not run what the label does not belong to.
        if (command !== undefined && !commandsOf(extension).includes(command)) invalid();
        running.status = item && {
          extension: nameOf(extension),
          folder: extension.folder,
          text: text(item.text, 100),
          tooltip: item.tooltip === undefined ? undefined : text(item.tooltip, 500),
          command,
        };
        return showStatus();
      }
      case "editor":
        return host.editor();
      case "edit": {
        const { document, version } = params;
        const edits = list(params.edits, 10_000).map((edit) => ({
          start: position(fields(edit).start),
          end: position(fields(edit).end),
          text: text(fields(edit).text),
        }));
        if (typeof document !== "number" || typeof version !== "number") return invalid();
        return host.edit(document, version, edits);
      }
      case "setting": {
        const { configuration } = extension.contributes ?? {};
        if (!configuration) return undefined;
        const found = extensionSections([{ ...configuration, extension }])
          .flatMap((section) => section.fields)
          .find((field) => field.key === params.key);
        return found && valueOf(found, host.settings());
      }
      default:
        return invalid();
    }
  }

  function receive(entry: Entry, running: Running, message: unknown): void {
    // What a stopped worker had already sent is still delivered.
    if (entry.alive !== running) return;
    const { type, id, method, params, message: reason } = fields(message);
    // The extension can make the runtime answer a ping that was never sent.
    if (type === "pong" && running.unanswered > 0) {
      running.unanswered = running.messages = 0;
      return;
    }
    if (flooded(entry, running)) return;
    if (type === "ready") running.ready = true;
    else if (type === "failed") failure(entry, String(reason).slice(0, 500));
    else if (type === "call") {
      const reply = (result: Fields) => {
        if (entry.alive === running) running.worker.post({ type: "result", id, ...result });
      };
      const refuse = (error: unknown) =>
        reply({ error: error instanceof Error ? error.message : String(error) });
      try {
        Promise.resolve(answer(entry, running, method, fields(params))).then(
          (value) => reply({ value }),
          refuse,
        );
      } catch (error) {
        refuse(error);
      }
    }
  }

  function start(entry: Entry): Promise<Running | undefined> {
    const current = () => entries.get(entry.extension.folder) === entry;
    return (entry.running ??= host.read(entry.extension.main!).then(
      (source) => {
        if (!current()) return undefined;
        const running: Running = {
          worker: undefined!,
          abort: new AbortController(),
          timer: setInterval(() => {
            if (running.unanswered++ < MAX_UNANSWERED) {
              running.worker.post({ type: "ping" });
              return;
            }
            stop(entry);
            host.report(t("extension.stuck", { name: nameOf(entry.extension) }));
          }, PING_EVERY),
          ready: false,
          unanswered: 0,
          messages: 0,
          status: undefined,
        };
        entry.alive = running;
        running.worker = host.spawn(
          `${runtime}\n;(function () {\n${source}\n}).call(self);\nself.nubReady();\n`,
          (message) => receive(entry, running, message),
          (why) => {
            if (entry.alive !== running || flooded(entry, running)) return;
            // Without its `main` having run to the end there is nothing to keep.
            if (!running.ready) stop(entry);
            failure(entry, why);
          },
        );
        return running;
      },
      (error) => {
        delete entry.running;
        failure(entry, error instanceof Error ? error.message : String(error));
        return undefined;
      },
    ));
  }

  return {
    /** Keeps the workers of what stays, and ends those of what was removed or disabled. */
    update(extensions: Extension[]): void {
      const wanted = new Map(
        extensions
          .filter(({ enabled, main }) => enabled && main !== undefined)
          .map((extension) => [extension.folder, extension]),
      );
      for (const [folder, entry] of entries) {
        const next = wanted.get(folder);
        if (next && entry.key === `${next.version}\n${next.main}`) {
          entry.extension = next;
          continue;
        }
        stop(entry);
        entries.delete(folder);
      }
      for (const [folder, extension] of wanted) {
        if (entries.has(folder)) continue;
        const entry = { extension, key: `${extension.version}\n${extension.main}` };
        entries.set(folder, entry);
        // Without a command nothing else would ever start it.
        if (!commandsOf(extension).length) void start(entry);
      }
    },
    /** Starts the extension that declares `command`, unless it runs already. */
    async execute(command: string): Promise<void> {
      const entry = [...entries.values()].find(({ extension }) =>
        commandsOf(extension).includes(command),
      );
      if (!entry) return;
      (await start(entry))?.worker.post({ type: "execute", command });
    },
    didSave(document: { path: string; language: string }): void {
      for (const { alive } of entries.values()) alive?.worker.post({ type: "save", document });
    },
  };
}

export interface ContributedCommand {
  id: string;
  title: string;
}

/**
 * The commands and shortcuts to add to the editor's own. `isCore` says which ids it has already;
 * those, and then the first extension, keep a name that two ask for.
 */
export function contributedCommands(
  contributions: Pick<Contributions, "commands" | "keybindings">,
  isCore: (command: string) => boolean,
): { commands: ContributedCommand[]; keybindings: Keybinding[]; problems: string[] } {
  const owners = new Map<string, Extension>();
  const commands: ContributedCommand[] = [];
  const problems: string[] = [];
  for (const { command, title, category, extension } of contributions.commands) {
    if (extension.main === undefined) continue;
    if (isCore(command) || owners.has(command)) {
      problems.push(t("extension.commandTaken", { name: nameOf(extension), command }));
      continue;
    }
    owners.set(command, extension);
    commands.push({ id: command, title: category ? `${category}: ${title}` : title });
  }
  const keybindings = contributions.keybindings.flatMap(({ command, key, extension }) => {
    // By folder: reactive state wraps one extension in a different proxy in each list.
    if (!isCore(command) && owners.get(command)?.folder !== extension.folder) return [];
    const parsed = parseKey(key);
    if (parsed) return [{ command, ...parsed }];
    problems.push(t("extension.badKey", { name: nameOf(extension), key }));
    return [];
  });
  return { commands, keybindings, problems };
}
