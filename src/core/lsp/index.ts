import { samePath } from "../documents";
import { t } from "../i18n";
import { createClient } from "./client";
import { fromFileUri, toFileUri, toMarkers, type Capabilities, type Diagnostic } from "./protocol";

export * from "./protocol";

export type ServerEvent = { kind: "message"; body: string } | { kind: "exit"; detail: string };

export interface Connection {
  send(message: string): Promise<void>;
  stop(): Promise<void>;
}

export interface ServerHost {
  /** `output` is what the program printed for `versionArgs`; `null` when there is no program. */
  find(
    command: string,
    configured: string | undefined,
    versionArgs: string[] | undefined,
  ): Promise<{ path: string; output: string | null } | null>;
  start(path: string, args: string[], on: (event: ServerEvent) => void): Promise<Connection>;
}

// As in the manifest.
export interface ServerSpec {
  language: string;
  command: string;
  args?: string[];
  pathSetting?: string;
  minVersion?: string;
  versionPattern?: string;
}

export interface OpenDocument {
  id: number;
  path: string | undefined;
  /** Stands for the path of a document that has none. */
  name: string;
  language: string;
  /** `version` grows with every change of the text. */
  content(): { text: string; version: number } | undefined;
}

export interface Workspace {
  documents: OpenDocument[];
  specs: ServerSpec[];
  settings: Record<string, unknown>;
  root: string | undefined;
}

export interface Session {
  capabilities: Capabilities;
  uri: string;
  request<T>(method: string, params: object): Promise<T>;
}

export interface Editor {
  /** Called once a server can answer; the result is called when it no longer can. */
  ready(language: string, capabilities: Capabilities): () => void;
  diagnostics(id: number, markers: ReturnType<typeof toMarkers>): void;
  report(message: string): void;
}

export function versionIn(
  output: string,
  pattern = String.raw`(\d+(?:\.\d+)+)`,
): string | undefined {
  const found = new RegExp(pattern).exec(output);
  return found?.[1] ?? found?.[0];
}

export function isOlder(version: string, minimum: string): boolean {
  const parts = (text: string) => text.split(".").map((part) => parseInt(part, 10) || 0);
  const [found, needed] = [parts(version), parts(minimum)];
  for (let i = 0; i < Math.max(found.length, needed.length); i++) {
    const difference = (found[i] ?? 0) - (needed[i] ?? 0);
    if (difference) return difference < 0;
  }
  return false;
}

class Problem extends Error {}

interface Server {
  // Whatever it was started with; a change of it starts the server anew.
  key: string;
  // Set once the server can be told about documents.
  capabilities?: Capabilities;
  client?: ReturnType<typeof createClient>;
  stop: () => void;
  // It has failed or been stopped, and nothing is left to report about it.
  dead?: boolean;
  /** Why it is gone, told again to whoever opens another document of its language. */
  failure?: { message: string; told: Set<number> };
  opened: Map<number, { uri: string; path: string | undefined; version: number }>;
}

export function createLanguageServers(host: ServerHost, editor: Editor) {
  const servers = new Map<string, Server>();
  let workspace: Workspace = { documents: [], specs: [], settings: {}, root: undefined };

  function setting(spec: ServerSpec): string | undefined {
    const value = spec.pathSetting === undefined ? undefined : workspace.settings[spec.pathSetting];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
  }

  // Only what shapes the process: the rest of a spec changes with the interface language.
  const keyOf = (spec: ServerSpec, root: string | undefined) => {
    const { command, args, minVersion, versionPattern } = spec;
    return JSON.stringify([setting(spec), root, command, args, minVersion, versionPattern]);
  };

  async function locate(spec: ServerSpec, configured: string | undefined): Promise<string> {
    const { command, minVersion } = spec;
    const program = await host.find(command, configured, minVersion ? ["--version"] : undefined);
    if (!program) {
      const name = configured ?? command;
      throw new Problem(
        spec.pathSetting
          ? t("server.notFoundSetting", { name, setting: spec.pathSetting })
          : t("server.notFound", { name }),
      );
    }
    if (minVersion) {
      const found = versionIn(program.output ?? "", spec.versionPattern);
      if (!found) throw new Problem(t("server.noVersion", { name: program.path, minVersion }));
      if (isOlder(found, minVersion)) {
        throw new Problem(t("server.tooOld", { name: program.path, found, minVersion }));
      }
    }
    return program.path;
  }

  /** Ends the server but keeps its entry, so that it is not started again with the same key. */
  function shutDown(server: Server): void {
    server.dead = true;
    server.stop();
    for (const id of server.opened.keys()) editor.diagnostics(id, []);
    server.opened.clear();
  }

  function fail(language: string, server: Server, message: string): void {
    const { documents } = workspace;
    const told = documents.filter((document) => document.language === language);
    server.failure = { message, told: new Set(told.map(({ id }) => id)) };
    editor.report(message);
  }

  function publish(server: Server, method: string, params: unknown): void {
    if (method !== "textDocument/publishDiagnostics") return;
    const { uri, diagnostics } = params as { uri: string; diagnostics: Diagnostic[] };
    for (const [id, document] of server.opened) {
      if (matches(document, uri)) editor.diagnostics(id, toMarkers(diagnostics));
    }
  }

  async function start(spec: ServerSpec, server: Server): Promise<void> {
    const current = () => servers.get(spec.language) === server;
    try {
      const path = await locate(spec, setting(spec));
      if (!current()) return;

      let dispose: (() => void) | undefined;
      let stopped = false;
      let connection: Promise<Connection>;
      // One after another: concurrent sends could arrive out of order.
      let sent: Promise<unknown> = Promise.resolve();
      const client = createClient(
        (message) => {
          sent = sent.then(async () => (await connection).send(message)).catch(() => undefined);
        },
        (method, params) => publish(server, method, params),
      );
      const end = () => {
        stopped = true;
        client.close();
        dispose?.();
        server.capabilities = undefined;
      };
      connection = host.start(path, spec.args ?? [], (event) => {
        if (stopped) return;
        if (event.kind === "message") return client.receive(event.body);
        end();
        shutDown(server);
        const message = t("server.stopped", { name: spec.command, detail: event.detail });
        fail(spec.language, server, message);
      });
      server.client = client;
      server.stop = () => {
        if (stopped) return;
        end();
        void connection.then((open) => open.stop()).catch(() => undefined);
      };
      await connection;

      const root = workspace.root === undefined ? null : toFileUri(workspace.root);
      const { capabilities } = await client.request<{ capabilities: Capabilities }>("initialize", {
        processId: null,
        rootUri: root,
        workspaceFolders: root === null ? null : [{ uri: root, name: workspace.root }],
        capabilities: {
          general: { positionEncodings: ["utf-16"] },
          textDocument: {
            publishDiagnostics: {},
            hover: { contentFormat: ["markdown", "plaintext"] },
            definition: { linkSupport: true },
            completion: { completionItem: { snippetSupport: true } },
            documentSymbol: { hierarchicalDocumentSymbolSupport: true },
          },
        },
      });
      if (stopped) return;
      client.notify("initialized", {});
      server.capabilities = capabilities;
      dispose = editor.ready(spec.language, capabilities);
      sync();
    } catch (error) {
      if (!current() || server.dead) return;
      shutDown(server);
      fail(
        spec.language,
        server,
        error instanceof Problem
          ? error.message
          : t("server.failed", { name: spec.command, detail: String(error) }),
      );
    }
  }

  const uriOf = ({ path, name }: OpenDocument) =>
    path === undefined ? `untitled:${encodeURIComponent(name)}` : toFileUri(path);

  function sync(): void {
    const { documents, specs, root } = workspace;
    for (const [language, server] of servers) {
      const spec = specs.find((known) => known.language === language);
      if (!spec || server.key !== keyOf(spec, root)) {
        shutDown(server);
        servers.delete(language);
        continue;
      }
      for (const [id, { uri }] of server.opened) {
        const document = documents.find((known) => known.id === id);
        if (document?.language === language && uriOf(document) === uri) continue;
        server.client!.notify("textDocument/didClose", { textDocument: { uri } });
        server.opened.delete(id);
        editor.diagnostics(id, []);
      }
    }
    for (const document of documents) {
      const spec = specs.find((known) => known.language === document.language);
      if (!spec) continue;
      let server = servers.get(spec.language);
      if (!server) {
        server = {
          key: keyOf(spec, root),
          stop: () => undefined,
          opened: new Map(),
        };
        servers.set(spec.language, server);
        void start(spec, server);
      }
      if (server.failure && !server.failure.told.has(document.id)) {
        server.failure.told.add(document.id);
        editor.report(server.failure.message);
      }
      if (!server.capabilities || server.opened.has(document.id)) continue;
      // A document without its text yet comes with a later update.
      const content = document.content();
      if (!content) continue;
      const uri = uriOf(document);
      server.opened.set(document.id, { uri, path: document.path, version: content.version });
      server.client!.notify("textDocument/didOpen", {
        textDocument: { uri, languageId: document.language, ...content },
      });
    }
  }

  function matches(document: { uri: string; path: string | undefined }, uri: string): boolean {
    const path = fromFileUri(uri);
    return (
      document.uri === uri ||
      (path !== undefined && document.path !== undefined && samePath(path, document.path))
    );
  }

  function serverOf(id: number) {
    for (const server of servers.values()) {
      const document = server.opened.get(id);
      if (document) return { server, document };
    }
    return undefined;
  }

  return {
    update(next: Workspace): void {
      workspace = next;
      sync();
    },
    /** To be called right after the text of a document changes, before anything is asked. */
    change(id: number): void {
      const found = serverOf(id);
      const content = workspace.documents.find((document) => document.id === id)?.content();
      if (!found || !content || content.version === found.document.version) return;
      found.document.version = content.version;
      found.server.client!.notify("textDocument/didChange", {
        textDocument: { uri: found.document.uri, version: content.version },
        contentChanges: [{ text: content.text }],
      });
    },
    /** The open document a server means by `uri`. */
    documentAt(uri: string): number | undefined {
      return workspace.documents.find(({ path, ...document }) =>
        matches({ uri: uriOf({ path, ...document }), path }, uri),
      )?.id;
    },
    session(id: number): Session | undefined {
      const found = serverOf(id);
      if (!found) return undefined;
      const { client, capabilities } = found.server;
      return {
        capabilities: capabilities!,
        uri: found.document.uri,
        request: (method, params) => client!.request(method, params),
      };
    },
  };
}
