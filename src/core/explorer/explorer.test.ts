import { describe, expect, it } from "vitest";
import * as explorer from ".";
import type { FileSystem } from ".";

// Paths ending in "/" are folders.
function fakeFs(...initial: string[]): FileSystem {
  let paths = initial;
  const bare = (path: string) => path.replace(/\/$/, "");
  const add = (path: string) => {
    if (paths.some((known) => bare(known) === bare(path))) throw new Error("exists");
    paths.push(path);
    return bare(path);
  };
  return {
    async listDir(dir) {
      return paths
        .filter((path) => bare(path).slice(0, bare(path).lastIndexOf("/")) === dir)
        .map((path) => ({
          name: explorer.baseName(path),
          path: bare(path),
          isDir: path.endsWith("/"),
        }))
        .sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
    },
    createFile: async (parent, name) => add(`${parent}/${name}`),
    createDir: async (parent, name) => add(`${parent}/${name}/`),
    async rename(path, name) {
      const target = `${path.slice(0, path.lastIndexOf("/"))}/${name}`;
      paths = paths.map((old) =>
        explorer.isWithin(bare(old), path) ? target + old.slice(path.length) : old,
      );
      return target;
    },
    async moveToTrash(path) {
      paths = paths.filter((old) => !explorer.isWithin(bare(old), path));
    },
  };
}

const sample = () =>
  fakeFs("/r/src/", "/r/src/lib/", "/r/src/lib/a", "/r/src-old/", "/r/b", "/r/c");

const shown = (tree: explorer.Tree) =>
  explorer.rows(tree).map((row) => `${"  ".repeat(row.depth)}${row.entry.name}`);

async function opened() {
  const fs = sample();
  const tree = await explorer.openTree(fs, "/r");
  return { fs, tree };
}

describe("explorer", () => {
  it("loads a folder only when it is expanded, and reloads it the next time", async () => {
    const { fs, tree } = await opened();
    expect(Object.keys(tree.children)).toEqual(["/r"]);
    await explorer.toggle(tree, fs, "/r/src");
    expect(shown(tree)).toEqual(["src", "  lib", "src-old", "b", "c"]);
    await explorer.toggle(tree, fs, "/r/src");
    await fs.createFile("/r/src", "new");
    await explorer.toggle(tree, fs, "/r/src");
    expect(shown(tree)).toContain("  new");
  });

  it("navigates with the keyboard", async () => {
    const { fs, tree } = await opened();
    const press = async (key: string) => {
      const dir = explorer.navigate(tree, key);
      if (dir) await explorer.expand(tree, fs, dir);
      return tree.selected;
    };
    expect(await press("ArrowDown")).toBe("/r/src");
    expect(await press("ArrowRight")).toBe("/r/src");
    expect(await press("ArrowRight")).toBe("/r/src/lib");
    expect(await press("ArrowLeft")).toBe("/r/src");
    expect(await press("End")).toBe("/r/c");
    expect(await press("ArrowDown")).toBe("/r/c");
    expect(await press("Home")).toBe("/r/src");
    await press("ArrowLeft");
    expect(shown(tree)).toEqual(["src", "src-old", "b", "c"]);
  });

  it("creates next to a selected file and inside a selected folder", async () => {
    const { fs, tree } = await opened();
    expect(explorer.targetFolder(tree)).toBe("/r");
    tree.selected = "/r/b";
    expect(explorer.targetFolder(tree)).toBe("/r");
    tree.selected = "/r/src";
    expect(explorer.targetFolder(tree)).toBe("/r/src");
    await explorer.expand(tree, fs, "/r/src");
    await explorer.create(tree, fs, "/r/src", "x", false);
    expect(tree.selected).toBe("/r/src/x");
    expect(shown(tree)).toContain("  x");
  });

  it("keeps folders open after renaming an ancestor, leaving look-alike siblings alone", async () => {
    const { fs, tree } = await opened();
    await explorer.expand(tree, fs, "/r/src");
    await explorer.expand(tree, fs, "/r/src/lib");
    await explorer.expand(tree, fs, "/r/src-old");
    tree.selected = "/r/src/lib/a";
    await explorer.rename(tree, fs, "/r/src", "app");
    expect(shown(tree)).toEqual(["app", "  lib", "    a", "src-old", "b", "c"]);
    expect(tree.selected).toBe("/r/app/lib/a");
    expect(tree.expanded["/r/src-old"]).toBe(true);
  });

  it("selects a neighbour after removing", async () => {
    const { fs, tree } = await opened();
    tree.selected = "/r/b";
    await explorer.remove(tree, fs, "/r/b");
    expect(tree.selected).toBe("/r/c");
    await explorer.remove(tree, fs, "/r/c");
    expect(tree.selected).toBe("/r/src-old");
  });

  it("leaves the tree as it was when an operation fails", async () => {
    const { fs, tree } = await opened();
    tree.selected = "/r/b";
    await expect(explorer.create(tree, fs, "/r", "c", false)).rejects.toThrow("exists");
    expect(shown(tree)).toEqual(["src", "src-old", "b", "c"]);
    expect(tree.selected).toBe("/r/b");
  });
});

describe("joinPath", () => {
  it.each([
    ["C:\\work", "src\\a.ts", "C:\\work\\src\\a.ts"],
    ["C:\\", "a.ts", "C:\\a.ts"],
    ["/home/me", "a.ts", "/home/me/a.ts"],
  ])("joins %s and %s", (folder, relative, path) => {
    expect(explorer.joinPath(folder, relative)).toBe(path);
  });
});
