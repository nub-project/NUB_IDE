export interface Entry {
  name: string;
  path: string;
  isDir: boolean;
}

export interface FileSystem {
  listDir(path: string): Promise<Entry[]>;
  createFile(parent: string, name: string): Promise<string>;
  createDir(parent: string, name: string): Promise<string>;
  rename(path: string, name: string): Promise<string>;
  moveToTrash(path: string): Promise<void>;
}

// Plain records, so that the UI can make the whole tree reactive.
export interface Tree {
  root: string;
  children: Record<string, Entry[]>;
  expanded: Record<string, boolean>;
  selected: string | undefined;
}

export interface Row {
  entry: Entry;
  depth: number;
  parent: string;
  expanded: boolean;
}

export async function openTree(fs: FileSystem, root: string): Promise<Tree> {
  return { root, children: { [root]: await fs.listDir(root) }, expanded: {}, selected: undefined };
}

export function isWithin(path: string, folder: string): boolean {
  return path === folder || (path.startsWith(folder) && /[\\/]/.test(path.charAt(folder.length)));
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

export function joinPath(folder: string, relative: string): string {
  const separator = folder.includes("\\") ? "\\" : "/";
  return folder.replace(/[\\/]$/, "") + separator + relative;
}

export function parentPath(path: string): string {
  const parent = path.replace(/[\\/][^\\/]*$/, "");
  // A root keeps its separator: "C:" alone means something else.
  return parent === "" || /^[a-z]:$/i.test(parent) ? path.slice(0, parent.length + 1) : parent;
}

export function rows(tree: Tree, dir = tree.root, depth = 0): Row[] {
  return (tree.children[dir] ?? []).flatMap((entry) => {
    const expanded = entry.isDir && !!tree.expanded[entry.path];
    const row = { entry, depth, parent: dir, expanded };
    return expanded ? [row, ...rows(tree, entry.path, depth + 1)] : [row];
  });
}

export function selectedRow(tree: Tree): Row | undefined {
  return rows(tree).find((row) => row.entry.path === tree.selected);
}

// The folder that "new file" and "new folder" create in.
export function targetFolder(tree: Tree): string {
  const row = selectedRow(tree);
  if (!row) return tree.root;
  return row.entry.isDir ? row.entry.path : row.parent;
}

// Listing again on every expansion picks up changes made since the last one.
export async function expand(tree: Tree, fs: FileSystem, dir: string): Promise<void> {
  if (dir === tree.root) return;
  tree.children[dir] = await fs.listDir(dir);
  tree.expanded[dir] = true;
}

export async function toggle(tree: Tree, fs: FileSystem, dir: string): Promise<void> {
  if (tree.expanded[dir]) collapse(tree, dir);
  else await expand(tree, fs, dir);
}

export function collapse(tree: Tree, dir: string): void {
  tree.expanded[dir] = false;
  if (tree.selected && tree.selected !== dir && isWithin(tree.selected, dir)) tree.selected = dir;
}

/** Moves through the tree. Returns the folder to expand when the key asks for one. */
export function navigate(tree: Tree, key: string): string | undefined {
  const all = rows(tree);
  const index = all.findIndex((row) => row.entry.path === tree.selected);
  const row = all[index];
  const select = (next: number) => {
    const found = all[Math.max(0, Math.min(all.length - 1, next))];
    if (found) tree.selected = found.entry.path;
  };

  if (key === "ArrowDown") select(index + 1);
  else if (key === "ArrowUp") select(index - 1);
  else if (key === "Home") select(0);
  else if (key === "End") select(all.length - 1);
  else if (key === "ArrowRight" && row?.entry.isDir) {
    if (!row.expanded) return row.entry.path;
    if (all[index + 1]?.parent === row.entry.path) select(index + 1);
  } else if (key === "ArrowLeft" && row) {
    if (row.expanded) collapse(tree, row.entry.path);
    else if (row.parent !== tree.root) tree.selected = row.parent;
  }
  return undefined;
}

export async function create(
  tree: Tree,
  fs: FileSystem,
  dir: string,
  name: string,
  isDir: boolean,
): Promise<string> {
  const path = await (isDir ? fs.createDir(dir, name) : fs.createFile(dir, name));
  tree.children[dir] = await fs.listDir(dir);
  tree.selected = path;
  return path;
}

export async function rename(
  tree: Tree,
  fs: FileSystem,
  path: string,
  name: string,
): Promise<string> {
  const parent = parentOf(tree, path);
  const target = await fs.rename(path, name);
  const moved = (old: string) => (isWithin(old, path) ? target + old.slice(path.length) : old);

  for (const dir of Object.keys(tree.children).filter((key) => isWithin(key, path))) {
    const expanded = !!tree.expanded[dir];
    forget(tree, dir);
    if (!expanded) continue;
    tree.children[moved(dir)] = await fs.listDir(moved(dir));
    tree.expanded[moved(dir)] = true;
  }
  tree.children[parent] = await fs.listDir(parent);
  if (tree.selected) tree.selected = moved(tree.selected);
  return target;
}

export async function remove(tree: Tree, fs: FileSystem, path: string): Promise<void> {
  const parent = parentOf(tree, path);
  const siblings = tree.children[parent] ?? [];
  const index = siblings.findIndex((entry) => entry.path === path);
  await fs.moveToTrash(path);

  for (const dir of Object.keys(tree.children)) {
    if (isWithin(dir, path)) forget(tree, dir);
  }
  const left = await fs.listDir(parent);
  tree.children[parent] = left;
  if (tree.selected && isWithin(tree.selected, path)) {
    const next = left[Math.min(index, left.length - 1)];
    tree.selected = next?.path ?? (parent === tree.root ? undefined : parent);
  }
}

/** Lists the folder of `path` again, if the tree shows it without that entry. */
export async function reveal(tree: Tree, fs: FileSystem, path: string): Promise<void> {
  const dir = parentPath(path);
  const listed = tree.children[dir];
  if (listed && !listed.some((entry) => entry.path === path)) {
    tree.children[dir] = await fs.listDir(dir);
  }
}

function forget(tree: Tree, dir: string): void {
  delete tree.children[dir];
  delete tree.expanded[dir];
}

function parentOf(tree: Tree, path: string): string {
  const found = Object.entries(tree.children).find(([, entries]) =>
    entries.some((entry) => entry.path === path),
  );
  return found?.[0] ?? tree.root;
}
