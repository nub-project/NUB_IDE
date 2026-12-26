import { tick } from "svelte";
import {
  activeDocument,
  cleanWithin,
  close,
  closeAll,
  confirmClose,
  createUntitled,
  findByPath,
  isDirty,
  open,
  renamePaths,
  samePath,
  save,
  type CloseChoice,
  type Document,
  type Documents,
} from "../core/documents";
import * as explorer from "../core/explorer";
import type { Registry } from "../core/extensions";
import { languageFor, loadSnippets, type Language, type LoadedTheme } from "../core/highlight";
import { t } from "../core/i18n";
import { languageField, themeField, valueOf, type Value } from "../core/settings";
import { alreadyExists, backend, describeError, isNotFound } from "./backend";
import {
  content,
  createModel,
  disposeModel,
  focusEditor,
  reveal,
  snapshot,
  setEditorTheme,
  setHighlighting,
  setLanguage,
  setSnippets,
  version,
  type Target,
} from "./editor";
import { brokenFile, files, loadInstalledExtensions, type Icons } from "./extensions";
import { startLanguage, useLanguage } from "./language.svelte";
import { createEditorServers } from "./lsp";
import { picker } from "./picker.svelte";
import { flushSettings, loadSettings, settings, writeSetting } from "./settings.svelte";
import { applyTheme } from "./theme";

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
  documents: { list: [], active: undefined, lastId: 0 } as Documents,
  // A tab without a document, shown while no document is active.
  settingsOpen: false,
  recent: [] as string[],
  extensions: undefined as Registry | undefined,
  languages: [] as Language[],
  icons: new Map() as Icons,
  themes: [] as LoadedTheme[],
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
  // Replacing an open question would leave its caller waiting forever.
  if (workspace.question) return Promise.resolve(undefined);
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

export function documentName(doc: Document): string {
  return doc.path === undefined
    ? t("tab.untitled", { number: String(doc.untitled) })
    : explorer.baseName(doc.path);
}

const servers = createEditorServers({
  report(message) {
    workspace.notice = [workspace.notice, message].filter(Boolean).join("\n");
  },
  showDocument(id, target) {
    showDocument(id);
    void revealSoon(id, target);
  },
  openPath(path, target) {
    void openFile(path, true).then(() => {
      const doc = activeDocument(workspace.documents);
      // The file may not have opened, which leaves another one on screen.
      if (doc?.path !== undefined && samePath(doc.path, path)) return revealSoon(doc.id, target);
    });
  },
});

// The editor shows the document only after the next update of the page.
async function revealSoon(id: number, target: Target | undefined): Promise<void> {
  await tick();
  if (target) reveal(id, target);
}

/** Tells the language servers what is open; it is safe to call at any time. */
export function syncServers(): void {
  servers.update({
    documents: workspace.documents.list.map((doc) => ({
      id: doc.id,
      path: doc.path,
      name: documentName(doc),
      language: languageFor(doc.path, workspace.languages),
      content: () => snapshot(doc.id),
    })),
    specs: workspace.extensions?.contributions.languageServers ?? [],
    settings: settings.stored,
    root: workspace.tree?.root,
  });
}

function track(doc: Document, text: string): void {
  createModel(doc.id, text, (next) => {
    doc.version = next;
    servers.change(doc.id);
  });
  // The tab's own effect may have run before there was a model to set.
  setLanguage(doc.id, languageFor(doc.path, workspace.languages));
  doc.version = doc.savedVersion = version(doc.id);
  syncServers();
}

function focusSoon(): void {
  void tick().then(focusEditor);
}

export function showDocument(id: number): void {
  workspace.documents.active = id;
  focusSoon();
}

export const settingsShown = () =>
  workspace.settingsOpen && workspace.documents.active === undefined;

export async function openSettings(): Promise<void> {
  workspace.settingsOpen = true;
  workspace.documents.active = undefined;
  // The file may have been edited outside the editor.
  await loadSettings();
}

export async function openSettingsFile(): Promise<void> {
  const { path } = settings;
  if (path === undefined) return;
  await attempt(async () => {
    // Creating never overwrites, and an empty file means no settings.
    await backend.createFile(explorer.parentPath(path), explorer.baseName(path)).catch((error) => {
      if (!alreadyExists(error)) throw error;
    });
    await openFile(path, true);
  });
}

export function closeSettings(): void {
  workspace.settingsOpen = false;
  workspace.documents.active ??= workspace.documents.list.at(-1)?.id;
  focusSoon();
}

export function saveSetting(key: string, value: Value): Promise<boolean> {
  return attempt(async () => {
    await writeSetting(key, value);
  });
}

export function newUntitled(): void {
  track(createUntitled(workspace.documents), "");
  focusSoon();
}

let writing: Promise<unknown> = Promise.resolve();

/** Saves are queued, so that an older text never lands on top of a newer one. */
function saveDocument(doc: Document, pickPath = false): Promise<boolean> {
  const next = writing.then(() => write(doc, pickPath));
  writing = next;
  return next;
}

async function write(doc: Document, pickPath: boolean): Promise<boolean> {
  const { documents, tree } = workspace;
  if (!documents.list.includes(doc)) return true;
  if (!pickPath && doc.path !== undefined && !isDirty(doc)) return true;
  let saved: string | undefined;
  await attempt(async () => {
    const name = documentName(doc);
    try {
      let path = pickPath ? undefined : doc.path;
      if (path === undefined) {
        const folder = doc.path === undefined ? tree?.root : explorer.parentPath(doc.path);
        path = (await backend.pickSavePath(folder ?? null, name)) ?? undefined;
        if (path === undefined) return;
      }
      const other = findByPath(documents, path);
      if (other && other !== doc && isDirty(other)) {
        workspace.notice = t("error.openElsewhere", { name: documentName(other) });
        return;
      }
      await save(doc, backend, content(doc.id), path);
      if (other && other !== doc) discard(other);
      saved = path;
    } catch (error) {
      workspace.notice = t("error.save", { name, reason: describeError(error) });
    }
    if (saved !== undefined && settings.path !== undefined && samePath(saved, settings.path)) {
      await loadSettings();
    }
    // Outside the `try`: the file is on disk even if its folder cannot be listed.
    if (saved !== undefined && workspace.tree) {
      await explorer.reveal(workspace.tree, backend, saved);
    }
  });
  return saved !== undefined;
}

export async function saveActive(pickPath = false): Promise<void> {
  const doc = activeDocument(workspace.documents);
  if (doc) await saveDocument(doc, pickPath);
}

function discard(doc: Document): void {
  disposeModel(doc.id);
  close(workspace.documents, doc.id);
}

async function chooseForClose(doc: Document): Promise<CloseChoice> {
  workspace.documents.active = doc.id;
  const answer = await ask({
    title: t("save.title", { name: documentName(doc) }),
    message: t("save.message"),
    choices: [
      { id: "cancel", label: t("dialog.cancel") },
      { id: "discard", label: t("save.discard"), danger: true },
      { id: "save", label: t("command.save") },
    ],
  });
  return answer === "save" || answer === "discard" ? answer : "cancel";
}

const settle = (docs: Document[]) => confirmClose(docs, chooseForClose, saveDocument);

export async function closeDocument(doc = activeDocument(workspace.documents)): Promise<void> {
  if (!doc) {
    if (settingsShown()) closeSettings();
    return;
  }
  if (await settle([doc])) discard(doc);
  focusSoon();
}

export async function closeAllTabs(): Promise<void> {
  if (await closeAll(workspace.documents, chooseForClose, saveDocument, discard)) {
    workspace.settingsOpen = false;
  }
  focusSoon();
}

export async function pickAndOpenFile(): Promise<void> {
  await attempt(async () => {
    const path = await backend.pickFile();
    if (path !== null) await openFile(path, true);
  });
}

export function openFolder(path: string): Promise<boolean> {
  return attempt(async () => {
    let tree: explorer.Tree;
    try {
      tree = await explorer.openTree(backend, path);
    } catch (error) {
      if (isNotFound(error)) workspace.recent = await backend.forgetFolder(path);
      throw error;
    }
    if (workspace.tree && !samePath(workspace.tree.root, path)) {
      const docs = [...workspace.documents.list];
      if (!(await settle(docs))) return;
      docs.forEach(discard);
    }
    workspace.tree = tree;
    workspace.draft = undefined;
    workspace.recent = await backend.rememberFolder(path);
  });
}

export async function pickFolder(): Promise<void> {
  await attempt(async () => {
    const path = await backend.pickFolder();
    if (path !== null) await openFolder(path);
  });
}

export async function openFile(path: string, focus = false): Promise<void> {
  await attempt(async () => {
    const { document: doc, opened } = await open(workspace.documents, backend, path);
    if (opened) {
      track(doc, opened.text);
      if (opened.mixed) {
        const eol = doc.eol === "\r\n" ? "CRLF" : doc.eol === "\r" ? "CR" : "LF";
        workspace.notice = t("file.mixedEndings", { name: documentName(doc), eol });
      }
    }
    if (focus) focusSoon();
  });
}

export async function start(): Promise<void> {
  await attempt(async () => {
    await backend.onCloseRequested(async () => {
      if (workspace.question) return false;
      // A field commits its text when it loses focus, which closing the window does not cause.
      const focused = document.activeElement;
      if (focused instanceof HTMLElement) focused.blur();
      await flushSettings();
      return settle([...workspace.documents.list]);
    });
  });
  await attempt(async () => {
    workspace.recent = await backend.recentFolders();
  });
  await loadSettings();
  const failure = workspace.notice;
  await attempt(async () => {
    const target = await backend.launchTarget();
    if (target?.isDir) await openFolder(target.path);
    else if (target) await openFile(target.path, true);
  });
  const notices = [workspace.notice ?? failure, settings.problem].filter(Boolean);
  workspace.notice = notices.join("\n") || undefined;
  await loadRegistry();
}

async function loadRegistry(): Promise<void> {
  // `attempt` clears the notice, which must not lose what went wrong before.
  const earlier = workspace.notice;
  let problems: string[] = [];
  await attempt(async () => {
    const { locale, registry, problems: packProblems } = await startLanguage();
    const loaded = await loadInstalledExtensions(registry);
    problems = [...loaded.problems, ...packProblems.map(brokenFile)];
    shownLocale = locale;
    workspace.extensions = registry;
    setHighlighting(loaded.highlighting);
    workspace.themes = loaded.highlighting.themes;
    workspace.languages = loaded.highlighting.languages;
    workspace.icons = loaded.icons;
  });
  const notices = new Set([earlier, workspace.notice, ...problems].filter(Boolean));
  workspace.notice = [...notices].join("\n") || undefined;
}

let shownLocale: string | undefined;

/** Applies a changed interface language to everything except Monaco's own strings. */
export async function syncLanguage(): Promise<void> {
  const field = languageField(workspace.extensions?.contributions.localizations ?? []);
  const wanted = valueOf(field, settings.stored) as string;
  if (!workspace.extensions || wanted === shownLocale) return;
  shownLocale = wanted;
  await attempt(async () => {
    const { registry, problems } = await useLanguage(wanted);
    const snippets = await loadSnippets(files, registry.contributions.snippets);
    workspace.extensions = registry;
    workspace.themes = workspace.themes.map((loaded) => {
      const found = registry.contributions.themes.find(
        ({ id, label }) => (id ?? label) === loaded.id,
      );
      return { ...loaded, label: found?.label ?? loaded.label };
    });
    setSnippets(snippets);
    if (problems.length) workspace.notice = problems.map(brokenFile).join("\n");
  });
}

export function activeTheme(): LoadedTheme | undefined {
  const field = themeField(workspace.themes);
  const id = valueOf(field, { [field.key]: picker.themePreview ?? settings.stored[field.key] });
  return workspace.themes.find((known) => known.id === id);
}

export function syncTheme(): void {
  const active = activeTheme();
  if (!active) return;
  applyTheme(active.theme);
  setEditorTheme(active.name);
  void backend.setWindowTheme(active.theme.type);
}

export async function chooseTheme(id: string): Promise<void> {
  picker.themePreview = id;
  await saveSetting(themeField(workspace.themes).key, id);
  picker.themePreview = undefined;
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
  const { tree, draft } = workspace;
  if (!tree || !draft) return true;
  const done = await attempt(async () => {
    if ("path" in draft) {
      if (name === draft.name) return;
      const target = await explorer.rename(tree, backend, draft.path, name);
      renamePaths(workspace.documents, draft.path, target);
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
      cleanWithin(workspace.documents, path).forEach(discard);
    });
  }
  focusTree();
}
