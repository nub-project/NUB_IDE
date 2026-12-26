import { tick } from "svelte";
import * as explorer from "../core/explorer";
import { t } from "../core/i18n";
import { backend, describeError, isNotFound } from "./backend";

export interface Choice {
  id: string;
  label: string;
  danger?: boolean;
}

export interface Question {
  title: string;
  message: string;
  // The first choice has the focus, so it must be the harmless one.
  choices: Choice[];
  answer: (id: string | undefined) => void;
}

export type Draft = { dir: string; isDir: boolean } | { dir: string; path: string; name: string };

export const workspace = $state({
  tree: undefined as explorer.Tree | undefined,
  draft: undefined as Draft | undefined,
  file: undefined as { path: string; text: string } | undefined,
  recent: [] as string[],
  question: undefined as Question | undefined,
  notice: undefined as string | undefined,
});

export const treeId = "explorer-tree";

export function focusTree(): void {
  void tick().then(() => document.getElementById(treeId)?.focus());
}

async function attempt(action: () => Promise<void>): Promise<boolean> {
  try {
    workspace.notice = undefined;
    await action();
    return true;
  } catch (error) {
    workspace.notice = describeError(error);
    return false;
  }
}

function ask(question: Omit<Question, "answer">): Promise<string | undefined> {
  return new Promise((resolve) => {
    workspace.question = {
      ...question,
      answer: (id) => {
        workspace.question = undefined;
        resolve(id);
      },
    };
  });
}

export function openFolder(path: string): Promise<boolean> {
  return attempt(async () => {
    try {
      workspace.tree = await explorer.openTree(backend, path);
    } catch (error) {
      if (isNotFound(error)) workspace.recent = await backend.forgetFolder(path);
      throw error;
    }
    workspace.draft = undefined;
    workspace.file = undefined;
    workspace.recent = await backend.rememberFolder(path);
  });
}

export async function pickFolder(): Promise<void> {
  await attempt(async () => {
    const path = await backend.pickFolder();
    if (path !== null) await openFolder(path);
  });
}

export async function openFile(path: string): Promise<void> {
  await attempt(async () => {
    workspace.file = { path, text: await backend.readFile(path) };
  });
}

export async function start(): Promise<void> {
  await attempt(async () => {
    workspace.recent = await backend.recentFolders();
  });
  const failure = workspace.notice;
  await attempt(async () => {
    const target = await backend.launchTarget();
    if (target?.isDir) await openFolder(target.path);
    else if (target) await openFile(target.path);
  });
  workspace.notice ??= failure;
}

export async function activate(entry: explorer.Entry): Promise<void> {
  const { tree } = workspace;
  if (!tree) return;
  tree.selected = entry.path;
  if (entry.isDir) await attempt(() => explorer.toggle(tree, backend, entry.path));
  else await openFile(entry.path);
}

export async function pressInTree(key: string): Promise<void> {
  const { tree } = workspace;
  if (!tree) return;
  const dir = explorer.navigate(tree, key);
  if (dir) await attempt(() => explorer.expand(tree, backend, dir));
}

export async function startCreating(isDir: boolean): Promise<void> {
  const { tree } = workspace;
  if (!tree) return;
  const dir = explorer.targetFolder(tree);
  if (await attempt(() => explorer.expand(tree, backend, dir))) workspace.draft = { dir, isDir };
}

export function startRenaming(): void {
  const row = workspace.tree && explorer.selectedRow(workspace.tree);
  if (row) workspace.draft = { dir: row.parent, path: row.entry.path, name: row.entry.name };
}

/** Keeps the draft open on failure, so that the typed name is not lost. */
export async function submitDraft(name: string): Promise<boolean> {
  const { tree, draft, file } = workspace;
  if (!tree || !draft) return true;
  const done = await attempt(async () => {
    if ("path" in draft) {
      if (name === draft.name) return;
      const target = await explorer.rename(tree, backend, draft.path, name);
      if (file && explorer.isWithin(file.path, draft.path)) {
        file.path = target + file.path.slice(draft.path.length);
      }
    } else {
      const path = await explorer.create(tree, backend, draft.dir, name, draft.isDir);
      if (!draft.isDir) await openFile(path);
    }
  });
  if (done) workspace.draft = undefined;
  return done;
}

export async function deleteSelected(): Promise<void> {
  const { tree } = workspace;
  const row = tree && explorer.selectedRow(tree);
  if (!tree || !row) return;
  const { path, name, isDir } = row.entry;
  const answer = await ask({
    title: t(isDir ? "delete.folder" : "delete.file", { name }),
    message: t("delete.restore"),
    choices: [
      { id: "cancel", label: t("dialog.cancel") },
      { id: "delete", label: t("command.delete"), danger: true },
    ],
  });
  if (answer === "delete") {
    await attempt(async () => {
      await explorer.remove(tree, backend, path);
      if (workspace.file && explorer.isWithin(workspace.file.path, path)) {
        workspace.file = undefined;
      }
    });
  }
  focusTree();
}
