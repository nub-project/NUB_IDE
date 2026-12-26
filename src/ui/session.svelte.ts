import { samePath } from "../core/documents";
import * as explorer from "../core/explorer";
import type { Groups } from "../core/groups";
import { capture, parseSession, restoreGroups } from "../core/session";
import { backend } from "./backend";
import { setViewState, viewState } from "./editor";
import { layout } from "./workbench.svelte";
import { documentById, focusSoon, loadDocument, workspace } from "./workspace.svelte";

// The cursor moves without telling anyone, so the session is compared on a timer.
const interval = 2000;

let file: string | undefined;
let written: string | undefined;
let timer: number | undefined;
let writing: Promise<unknown> = Promise.resolve();

function save(groups: Groups = workspace.groups): Promise<unknown> {
  // Until the restore is over, the empty window would overwrite what it is restoring.
  if (timer === undefined) return writing;
  const text = JSON.stringify(
    capture({
      folder: workspace.tree?.root,
      groups,
      layout,
      pathOf: (id) => documentById(id)?.path,
      viewOf: viewState,
    }),
  );
  if (text !== written) {
    written = text;
    // Losing the session is not worth a notice, nor keeping the window open.
    writing = writing.then(() => backend.writeFile(file!, text)).catch(() => (written = undefined));
  }
  return writing;
}

async function restore(launch: explorer.Entry | null): Promise<void> {
  const settings = await backend.settingsPath();
  file = explorer.joinPath(explorer.parentPath(settings), "session.json");
  const text = await backend.readFile(file).catch(() => undefined);
  const session = text === undefined ? undefined : parseSession(text);
  if (session) {
    Object.assign(layout, session.layout);
    const { folder } = session;
    // Another folder was asked for, and the tabs of the last one do not belong to it.
    if (!launch?.isDir || (folder !== undefined && samePath(launch.path, folder))) {
      if (folder !== undefined) {
        workspace.tree = await explorer.openTree(backend, folder).catch(() => undefined);
      }
      const { groups, views } = await restoreGroups(session, loadDocument);
      for (const { group, id, view } of views) setViewState(group, id, view);
      // Last: a tab that is drawn must already have its text and view.
      workspace.groups = groups;
      focusSoon();
    }
  }
  timer = window.setInterval(() => void save(), interval);
}

export const session = {
  restore,
  /** The last write: what changes afterwards is the closing of the window. */
  async close(groups: Groups): Promise<void> {
    const done = save(groups);
    window.clearInterval(timer);
    timer = undefined;
    await done;
  },
};
