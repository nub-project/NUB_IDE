import { tick } from "svelte";
import {
  cleanWithin,
  close,
  closeAll,
  confirmClose,
  createUntitled,
  encode,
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
import {
  activeTab,
  closeTab,
  createGroups,
  holders,
  moveToOther,
  removeTab,
  reveal as revealTab,
  show,
  split,
  type Groups,
  type Tab,
} from "../core/groups";
import type { Registry } from "../core/extensions";
import {
  languageFor,
  loadSnippets,
  theme,
  type Language,
  type LoadedTheme,
} from "../core/highlight";
import { t } from "../core/i18n";
import { languageField, themeField, valueOf, type Value } from "../core/settings";
import { alreadyExists, backend, describeError, isNotFound } from "./backend";
import {
  content,
  copyViewState,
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
import { didSave } from "./extension-host.svelte";
import { brokenFile, files, loadInstalledExtensions, type Icons } from "./extensions";
import { startLanguage, useLanguage } from "./language.svelte";
import { createEditorServers } from "./lsp";
import type { Problem } from "../core/problems";
import { picker } from "./picker.svelte";
import { flushSettings, loadSettings, settings, writeSetting } from "./settings.svelte";
import { setTerminalTheme } from "./terminals.svelte";
import { applyTheme } from "./theme";
import { checkFiles } from "./watching.svelte";

export interface Choice {
  id: string;
  label: string;
  danger?: boolean;
}

export interface Question {
  title: string;
  message: string;
  items?: string[];
  // The first choice has the focus, so it must be the harmless one.
  choices: Choice[];
  answer: (id: string | undefined) => void;
}

export type Draft = { dir: string; isDir: boolean } | { dir: string; path: string; name: string };

export const workspace = $state({
  tree: undefined as explorer.Tree | undefined,
  draft: undefined as Draft | undefined,
  documents: { list: [], lastId: 0 } as Documents,
  groups: createGroups(),
  // The group a dragged tab would move to.
  dropGroup: undefined as number | undefined,
  recent: [] as string[],
  extensions: undefined as Registry | undefined,
  languages: [] as Language[],
  icons: new Map() as Icons,
  themes: [] as LoadedTheme[],
  question: undefined as Question | undefined,
  notice: undefined as string | undefined,
  // By document id.
  problems: {} as Record<number, Problem[]>,
});

export function documentById(id: Tab | undefined): Document | undefined {
  return workspace.documents.list.find((doc) => doc.id === id);
}

export const activeDocument = () => documentById(activeTab(workspace.groups));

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

export function ask(question: Omit<Question, "answer">): Promise<string | undefined> {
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
  report: (message) => tell(message),
  languageOf: (path) => languageFor(path, workspace.languages),
  diagnostics(id, problems) {
    if (problems.length) workspace.problems[id] = problems;
    else delete workspace.problems[id];
  },
  showDocument(id, target) {
    showDocument(id);
    void revealSoon(id, target);
  },
  openPath(path, target) {
    void openAt(path, target);
  },
});

export async function openAt(path: string, target: Target | undefined): Promise<void> {
  await openFile(path, true);
  const doc = activeDocument();
  // The file may not have opened, which leaves another one on screen.
  if (doc?.path !== undefined && samePath(doc.path, path)) await revealSoon(doc.id, target);
}

// The editor shows the document only after the next update of the page.
export async function revealSoon(id: number, target: Target | undefined): Promise<void> {
  await tick();
  if (target) reveal(workspace.groups.focused, id, target);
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

export function focusSoon(): void {
  // Read now: an editor that gets another model takes the focus back, and its group with it.
  const group = workspace.groups.focused;
  void tick().then(() => focusEditor(group));
}

export function showDocument(id: number, group?: number): void {
  show(workspace.groups, id, group);
  focusSoon();
}

export function splitEditor(): void {
  const tab = activeTab(workspace.groups);
  const from = workspace.groups.focused;
  // Twice the settings would be two forms over one file, so `split` leaves them alone.
  if (typeof tab !== "number") return;
  const had = holders(workspace.groups, tab).length > 1;
  split(workspace.groups);
  if (!had) copyViewState(tab, from, workspace.groups.focused);
  focusSoon();
}

export function moveTab(tab = activeTab(workspace.groups), from = workspace.groups.focused): void {
  if (tab === undefined) return;
  const had = holders(workspace.groups, tab).length > 1;
  moveToOther(workspace.groups, from, tab);
  if (!had && typeof tab === "number") copyViewState(tab, from, workspace.groups.focused);
  focusSoon();
}

export async function openSettings(): Promise<void> {
  revealTab(workspace.groups, "settings");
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

export function saveSetting(key: string, value: Value | string[]): Promise<boolean> {
  return attempt(async () => {
    await writeSetting(key, value);
  });
}

export function newUntitled(): void {
  const doc = createUntitled(workspace.documents);
  track(doc, "");
  showDocument(doc.id);
}

let writing: Promise<unknown> = Promise.resolve();

/**
 * One at a time: what writes, renames or removes files, and what compares them with the documents.
 * So an older text never lands on a newer one, and no check sees half of an operation.
 */
export function queued<T>(action: () => Promise<T>): Promise<T> {
  const next = writing.then(action);
  writing = next.catch(() => undefined);
  return next;
}

export const saveDocument = (doc: Document, pickPath = false) => queued(() => write(doc, pickPath));

/** Whether the file holds something that the editor has never seen. */
async function changedOutside(doc: Document): Promise<boolean> {
  if (doc.disk === undefined || doc.path === undefined) return false;
  // A file that is gone or cannot be read is for the write itself to deal with.
  const raw = await backend.readFile(doc.path).catch(() => doc.disk);
  return raw !== doc.disk && raw !== encode(content(doc.id).text, doc);
}

async function write(doc: Document, pickPath: boolean): Promise<boolean> {
  const { documents, tree } = workspace;
  if (!documents.list.includes(doc) || doc.image !== undefined) return true;
  if (!pickPath && doc.path !== undefined && !isDirty(doc)) return true;
  if (!pickPath && (await changedOutside(doc))) {
    // Writing would lose it: the check asks what to do, once the queue is free.
    void checkFiles([doc.path!]);
    return false;
  }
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
      didSave(path);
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
  const doc = activeDocument();
  if (doc) await saveDocument(doc, pickPath);
}

function discard(doc: Document): void {
  disposeModel(doc.id);
  if (doc.image !== undefined) URL.revokeObjectURL(doc.image);
  removeTab(workspace.groups, doc.id);
  close(workspace.documents, doc.id);
}

async function chooseForClose(doc: Document): Promise<CloseChoice> {
  revealTab(workspace.groups, doc.id);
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

// Autosave must not write what the user is being asked about, or has just chosen to discard.
let settling = 0;

async function settle(docs: Document[]): Promise<boolean> {
  settling++;
  try {
    return await confirmClose(docs, chooseForClose, saveDocument);
  } finally {
    settling--;
  }
}

export const canAsk = () => !settling && !workspace.question;

// The text that could not be saved, so that its error is not repeated on every tick.
const unsaveable = new WeakMap<Document, number>();

export const forgetFailedSave = (doc: Document) => void unsaveable.delete(doc);

export async function autoSave(): Promise<void> {
  for (const doc of [...workspace.documents.list]) {
    if (settling || workspace.question) break;
    // Without a path there would be a dialog, and a removed file must not come back by itself.
    if (doc.path === undefined || doc.deleted || !isDirty(doc)) continue;
    if (unsaveable.get(doc) === doc.version) continue;
    const { version } = doc;
    const earlier = workspace.notice;
    if (!(await saveDocument(doc))) unsaveable.set(doc, version);
    // Saving clears the notice, which may be about something else and still unread.
    const lines = [earlier, workspace.notice].flatMap((text) => text?.split("\n") ?? []);
    workspace.notice = [...new Set(lines)].join("\n") || undefined;
  }
}

export async function closeEditor(
  tab = activeTab(workspace.groups),
  group = workspace.groups.focused,
): Promise<void> {
  if (tab === undefined) return;
  const doc = documentById(tab);
  // While the other group still shows the document, nothing can be lost.
  if (!doc || holders(workspace.groups, tab).length > 1) closeTab(workspace.groups, group, tab);
  else if (await settle([doc])) discard(doc);
  focusSoon();
}

export async function closeAllTabs(): Promise<void> {
  if (await closeAll(workspace.documents, chooseForClose, saveDocument, discard)) {
    removeTab(workspace.groups, "settings");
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

/** Reads the file unless it is open already, and shows it nowhere. */
async function load(path: string): Promise<Document> {
  const { document: doc, opened } = await open(workspace.documents, backend, path);
  if (opened) {
    track(doc, opened.text);
    if (opened.mixed) warnOfMixedEndings(doc);
  }
  return doc;
}

export function warnOfMixedEndings(doc: Document): void {
  const eol = doc.eol === "\r\n" ? "CRLF" : doc.eol === "\r" ? "CR" : "LF";
  tell(t("file.mixedEndings", { name: documentName(doc), eol }));
}

/** Appends to the notice, which may not have been read yet, unless it says this already. */
export function tell(message: string): void {
  const lines = workspace.notice?.split("\n") ?? [];
  if (!lines.includes(message)) workspace.notice = [...lines, message].join("\n");
}

/** For the session: a file that is gone or cannot be read is left out without a word. */
export const loadDocument = (path: string) =>
  load(path).then(
    ({ id }) => id,
    () => undefined,
  );

export async function openFile(path: string, focus = false): Promise<void> {
  await attempt(async () => {
    const doc = await load(path);
    show(workspace.groups, doc.id);
    if (focus) focusSoon();
  });
}

export interface SessionHooks {
  restore(launch: explorer.Entry | null): Promise<void>;
  close(groups: Groups): Promise<void>;
}

export async function start(session: SessionHooks): Promise<void> {
  await attempt(async () => {
    await backend.onCloseRequested(async () => {
      if (workspace.question) return false;
      // A field commits its text when it loses focus, which closing the window does not cause.
      const focused = document.activeElement;
      if (focused instanceof HTMLElement) focused.blur();
      await flushSettings();
      // Before the questions, each of which activates the tab it asks about.
      const groups = $state.snapshot(workspace.groups);
      const closing = await settle([...workspace.documents.list]);
      if (closing) {
        // Never taken back: the window is going away, discarded changes and all.
        settling++;
        await session.close(groups);
      }
      return closing;
    });
  });
  await loadSettings();
  const failure = workspace.notice;
  await attempt(async () => {
    const target = await backend.launchTarget();
    await session.restore(target);
    if (target?.isDir) {
      const restored = workspace.tree && samePath(workspace.tree.root, target.path);
      if (!restored) await openFolder(target.path);
    } else if (target) await openFile(target.path, true);
  });
  // After the restore: the welcome screen lists them only when no folder came back.
  const restoring = workspace.notice;
  await attempt(async () => {
    workspace.recent = await backend.recentFolders();
  });
  workspace.notice ??= restoring;
  const notices = [workspace.notice ?? failure, settings.problem].filter(Boolean);
  workspace.notice = notices.join("\n") || undefined;
  await loadRegistry();
}

/** Applies what was installed, removed, enabled or disabled, without a restart. */
export function reloadExtensions(): Promise<void> {
  return loadRegistry(() => {
    const stored = settings.stored[languageField([]).key];
    return useLanguage(typeof stored === "string" ? stored : "en");
  });
}

async function loadRegistry(read = startLanguage): Promise<void> {
  // `attempt` clears the notice, which must not lose what went wrong before.
  const earlier = workspace.notice;
  let problems: string[] = [];
  await attempt(async () => {
    const { locale, registry, problems: packProblems } = await read();
    const loaded = await loadInstalledExtensions(registry);
    problems = [...loaded.problems, ...packProblems.map(brokenFile)];
    shownLocale = locale;
    workspace.extensions = registry;
    setHighlighting(loaded.highlighting);
    workspace.themes = loaded.highlighting.themes;
    workspace.languages = loaded.highlighting.languages;
    workspace.icons = loaded.icons;
    for (const { id, path } of workspace.documents.list) {
      setLanguage(id, languageFor(path, workspace.languages));
    }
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
  // With every theme extension disabled, the neutral one of the highlighter remains.
  if (!active && (!workspace.extensions || workspace.themes.length)) return;
  const shown = active?.theme ?? theme("dark");
  applyTheme(shown);
  setEditorTheme(active?.name ?? "theme-0");
  setTerminalTheme(shown.colors);
  void backend.setWindowTheme(shown.type);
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
      await queued(async () => {
        const target = await explorer.rename(tree, backend, draft.path, name);
        renamePaths(workspace.documents, draft.path, target);
      });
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
    await attempt(() =>
      queued(async () => {
        // Picked before: once the files are gone, every document counts as unsaved.
        const clean = cleanWithin(workspace.documents, path);
        await explorer.remove(tree, backend, path);
        clean.forEach(discard);
      }),
    );
  }
  focusTree();
}
