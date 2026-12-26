import { untrack } from "svelte";
import {
  contributedCommands,
  createExtensionHost,
  type StatusItem,
  type Worker as ExtensionWorker,
} from "../core/extension-host";
import { languageFor } from "../core/highlight";
import { t } from "../core/i18n";
import type { Keybinding } from "../core/keybindings";
import { backend } from "./backend";
import { applyEdits, selectionOf, snapshot } from "./editor";
import { pickFrom } from "./picker.svelte";
import { settings } from "./settings.svelte";
import { commands } from "./workbench.svelte";
import { activeDocument, tell, workspace } from "./workspace.svelte";

export const hosted = $state({
  status: [] as StatusItem[],
  messages: [] as { id: number; extension: string; text: string }[],
  keybindings: [] as Keybinding[],
});

let lastMessage = 0;

// A blob has the origin and the CSP of the page, and a worker gets nothing of Tauri.
function spawn(
  script: string,
  receive: (message: unknown) => void,
  fail: (why: string) => void,
): ExtensionWorker {
  const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
  const worker = new Worker(url);
  worker.onmessage = ({ data }) => receive(data);
  worker.onerror = (event) => {
    event.preventDefault();
    fail(event.message);
  };
  return {
    post: (message) => worker.postMessage(message),
    terminate() {
      worker.terminate();
      URL.revokeObjectURL(url);
    },
  };
}

const host = createExtensionHost({
  read: backend.readFile,
  spawn,
  message(extension, text) {
    // The oldest make room, so that a talkative extension cannot cover the window.
    hosted.messages = [...hosted.messages.slice(-2), { id: ++lastMessage, extension, text }];
  },
  pick: pickFrom,
  editor() {
    const doc = activeDocument();
    const content = doc && snapshot(doc.id);
    if (!content) return undefined;
    return {
      document: doc.id,
      ...content,
      path: doc.path,
      language: languageFor(doc.path, workspace.languages),
      selection: selectionOf(workspace.groups.focused, doc.id),
    };
  },
  edit(document, version, edits) {
    if (activeDocument()?.id !== document || snapshot(document)?.version !== version) {
      throw new Error(t("extension.staleEdit"));
    }
    applyEdits(
      document,
      edits.map(({ start, end, text }) => ({
        line: start.line,
        column: start.column,
        endLine: end.line,
        endColumn: end.column,
        text,
      })),
    );
  },
  settings: () => settings.stored,
  status: (items) => (hosted.status = items),
  report: tell,
});

export const runExtensionCommand = (command: string) => void host.execute(command);

/** Applies a changed set of extensions: their commands, shortcuts and workers. */
export function syncExtensions(): void {
  const registry = workspace.extensions;
  if (!registry) return;
  // Only the set of extensions is what starts this again.
  untrack(() => {
    const added = contributedCommands(registry.contributions, commands.isOwn);
    commands.contribute(
      added.commands.map(({ id, title }) => ({
        id,
        title: { text: title },
        run: () => runExtensionCommand(id),
      })),
    );
    hosted.keybindings = added.keybindings;
    added.problems.forEach(tell);
    host.update(registry.extensions);
  });
}

export function didSave(path: string): void {
  host.didSave({ path, language: languageFor(path, workspace.languages) });
}
