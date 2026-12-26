import { decode, encode, samePath, type Document } from "../documents";
import { parentPath, type Entry, type Tree } from "../explorer";

/** The paths that changed outside, or null when anything may have. */
export type Changes = string[] | null;

export type Found = { raw: string } | "missing" | "unreadable";

export interface WatchedEditor {
  // With "\n" line endings.
  content(id: number): { text: string; version: number };
  /** Resolves to the version of the new text. */
  replace(id: number, edit: TextEdit): number;
}

/** Lines and columns start at 1. */
export interface TextEdit {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  text: string;
}

function within(path: string, folder: string): boolean {
  return (
    samePath(path.slice(0, folder.length), folder) &&
    (path.length === folder.length || /[\\/]/.test(path.charAt(folder.length) + folder.at(-1)!))
  );
}

/** Those whose file, or a folder above it, is among the changes. */
export function affectedDocuments(documents: Document[], changes: Changes): Document[] {
  return documents.filter(
    ({ path }) =>
      path !== undefined && (!changes || changes.some((changed) => within(path, changed))),
  );
}

/** The folders of open files that watching `root` does not cover. */
export function outsideFolders(documents: Document[], root: string | undefined): string[] {
  const folders = documents.flatMap(({ path }) =>
    path === undefined || (root !== undefined && within(path, root)) ? [] : [parentPath(path)],
  );
  return [...new Set(folders)].sort();
}

const isHigh = (code: number) => code >= 0xd800 && code < 0xdc00;
const isLow = (code: number) => code >= 0xdc00 && code < 0xe000;

/** One edit that keeps what both ends share, so that cursors outside it stay where they are. */
export function difference(from: string, to: string): TextEdit | undefined {
  if (from === to) return undefined;
  const shortest = Math.min(from.length, to.length);
  let start = 0;
  while (start < shortest && from[start] === to[start]) start++;
  if (isHigh(from.charCodeAt(start - 1))) start--;
  let kept = 0;
  while (kept < shortest - start && from.at(-1 - kept) === to.at(-1 - kept)) kept++;
  if (isLow(from.charCodeAt(from.length - kept))) kept--;
  const position = (offset: number) => {
    const lines = from.slice(0, offset).split("\n");
    return { line: lines.length, column: lines.at(-1)!.length + 1 };
  };
  const end = position(from.length - kept);
  return {
    ...position(start),
    endLine: end.line,
    endColumn: end.column,
    text: to.slice(start, to.length - kept),
  };
}

/** Takes the text of the file, and tells whether its line endings were mixed. */
export function reload(document: Document, raw: string, editor: WatchedEditor): boolean {
  const { text, mixed, bom, eol } = decode(raw);
  const edit = difference(editor.content(document.id).text, text);
  const version = edit ? editor.replace(document.id, edit) : editor.content(document.id).version;
  Object.assign(document, { bom, eol, disk: raw, deleted: false });
  document.version = document.savedVersion = version;
  return mixed;
}

/** The text of the editor stays, unsaved even if an undo brings back what was saved before. */
export function keep(document: Document, raw: string): void {
  Object.assign(document, { disk: raw, deleted: false, savedVersion: -1 });
}

export type Verdict =
  | { kind: "same" | "deleted" | "unreadable" }
  | { kind: "reloaded"; mixed: boolean }
  // Both the editor and the file have changed: only the user can choose.
  | { kind: "conflict"; raw: string };

/** Brings a document up to date with what was found on disk, unless that would lose edits. */
export function reconcile(document: Document, found: Found, editor: WatchedEditor): Verdict {
  if (found === "unreadable") return { kind: "unreadable" };
  if (found === "missing") {
    document.deleted = true;
    return { kind: "deleted" };
  }
  const { raw } = found;
  if (raw === document.disk) {
    document.deleted = false;
    return { kind: "same" };
  }
  const { text, version } = editor.content(document.id);
  if (encode(text, decode(raw)) === raw) {
    const { bom, eol } = decode(raw);
    Object.assign(document, { bom, eol, disk: raw, deleted: false, savedVersion: version });
    return { kind: "same" };
  }
  if (document.version !== document.savedVersion) return { kind: "conflict", raw };
  return { kind: "reloaded", mixed: reload(document, raw, editor) };
}

function forget(tree: Tree, folder: string): void {
  for (const known of Object.keys(tree.children)) {
    if (!within(known, folder)) continue;
    delete tree.children[known];
    delete tree.expanded[known];
  }
}

/** Lists again the folders on screen that the changes touch. */
export async function refreshTree(
  tree: Tree,
  listDir: (path: string) => Promise<Entry[]>,
  changes: Changes,
): Promise<void> {
  const shown = [tree.root, ...Object.keys(tree.expanded).filter((dir) => tree.expanded[dir])];
  // Parents first, so that a folder that is gone is not listed.
  for (const dir of shown.sort((a, b) => a.length - b.length)) {
    const touched =
      !changes || changes.some((path) => samePath(parentPath(path), dir) || within(dir, path));
    if (!touched || !tree.children[dir]) continue;
    const entries = await listDir(dir).catch(() => undefined);
    if (!entries) {
      if (dir === tree.root) tree.children[dir] = [];
      else forget(tree, dir);
      continue;
    }
    tree.children[dir] = entries;
    const folders = new Set(entries.filter((entry) => entry.isDir).map((entry) => entry.path));
    for (const known of Object.keys(tree.children)) {
      if (known !== tree.root && parentPath(known) === dir && !folders.has(known)) {
        forget(tree, known);
      }
    }
  }
  let { selected } = tree;
  const listed = (path: string) =>
    tree.children[parentPath(path)]?.some((entry) => entry.path === path);
  while (selected !== undefined && selected !== tree.root && !listed(selected)) {
    const parent = parentPath(selected);
    selected = parent === selected ? undefined : parent;
  }
  tree.selected = selected === tree.root ? undefined : selected;
}
