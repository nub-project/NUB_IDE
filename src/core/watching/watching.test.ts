import { describe, expect, test } from "vitest";
import { createUntitled, isDirty, open, save, type Documents } from "../documents";
import type { Entry, Tree } from "../explorer";
import {
  affectedDocuments,
  difference,
  keep,
  outsideFolders,
  reconcile,
  refreshTree,
  reload,
  type TextEdit,
} from "./index";

function apply(text: string, { line, column, endLine, endColumn, text: added }: TextEdit) {
  const offset = (at: number, col: number) =>
    text
      .split("\n")
      .slice(0, at - 1)
      .reduce((sum, row) => sum + row.length + 1, 0) +
    col -
    1;
  return text.slice(0, offset(line, column)) + added + text.slice(offset(endLine, endColumn));
}

async function opened(raw = "one\r\ntwo\r\n") {
  const documents: Documents = { list: [], lastId: 0 };
  const files = { readFile: async () => raw, writeFile: async () => {} };
  const { document } = await open(documents, files, "C:\\f\\a.txt");
  const buffer = { text: raw.replaceAll("\r\n", "\n"), version: 1 };
  const editor = {
    content: () => ({ ...buffer }),
    replace: (_: number, edit: TextEdit) => {
      buffer.text = apply(buffer.text, edit);
      return ++buffer.version;
    },
  };
  const type = (text: string) => {
    buffer.text = text;
    document.version = ++buffer.version;
  };
  return { documents, document, buffer, editor, files, type };
}

describe("a file changed outside", () => {
  test("replaces the text of a clean document", async () => {
    const { document, buffer, editor } = await opened();
    const verdict = reconcile(document, { raw: "\uFEFFone\n2\n" }, editor);
    expect(verdict).toEqual({ kind: "reloaded", mixed: false });
    expect(buffer.text).toBe("one\n2\n");
    expect([isDirty(document), document.bom, document.eol]).toEqual([false, true, "\n"]);
  });

  test("is not news after our own save", async () => {
    const { document, editor, files, type } = await opened();
    type("mine\n");
    await save(document, files, editor.content(), document.path!);
    type("mine and more\n");
    expect(reconcile(document, { raw: "mine\r\n" }, editor)).toEqual({ kind: "same" });
  });

  test("leaves the document clean when both say the same", async () => {
    const { document, editor, type } = await opened();
    type("new\n");
    expect(reconcile(document, { raw: "new\r\n" }, editor)).toEqual({ kind: "same" });
    expect(isDirty(document)).toBe(false);
  });

  test("asks about a dirty document and changes nothing by itself", async () => {
    const { document, buffer, editor, type } = await opened();
    type("mine\n");
    const verdict = reconcile(document, { raw: "theirs\n" }, editor);
    expect(verdict).toEqual({ kind: "conflict", raw: "theirs\n" });
    expect([buffer.text, document.disk]).toEqual(["mine\n", "one\r\ntwo\r\n"]);

    keep(document, "theirs\n");
    // Even back at the version that was saved.
    document.version = 1;
    expect(isDirty(document)).toBe(true);
    expect(reconcile(document, { raw: "theirs\n" }, editor)).toEqual({ kind: "same" });

    reload(document, "theirs\n", editor);
    expect([buffer.text, isDirty(document)]).toEqual(["theirs\n", false]);
  });

  test("keeps a deleted file, unsaved, until it returns", async () => {
    const { document, buffer, editor } = await opened();
    expect(reconcile(document, "missing", editor)).toEqual({ kind: "deleted" });
    expect([isDirty(document), buffer.text]).toEqual([true, "one\ntwo\n"]);
    reconcile(document, { raw: "one\r\ntwo\r\n" }, editor);
    expect([isDirty(document), document.deleted]).toEqual([false, false]);
  });

  test("is left alone when it cannot be read", async () => {
    const { document, editor } = await opened();
    expect(reconcile(document, "unreadable", editor)).toEqual({ kind: "unreadable" });
    expect(isDirty(document)).toBe(false);
  });
});

test("an edit keeps both ends and does not cut a character in two", () => {
  expect(difference("a\nb\nc", "a\nbb\nc")).toEqual({
    line: 2,
    column: 2,
    endLine: 2,
    endColumn: 2,
    text: "b",
  });
  expect(difference("x", "x")).toBeUndefined();
  for (const [from, to] of [
    ["x😀y", "x😁y"],
    ["😀", "🨀"],
    ["aaa", "aa"],
    ["", "new\n"],
  ] as const) {
    const edit = difference(from, to)!;
    expect(apply(from, edit)).toBe(to);
    // A lone half of a surrogate pair.
    expect(edit.text).not.toMatch(/\p{Surrogate}/u);
  }
});

test("finds the documents under what changed, whatever the case of a Windows path", async () => {
  const { documents } = await opened();
  createUntitled(documents);
  const found = (path: string) => affectedDocuments(documents.list, [path]).length;
  expect([found("c:/F/A.txt"), found("C:\\f"), found("C:\\f\\a"), found("C:\\")]).toEqual([
    1, 1, 0, 1,
  ]);
  expect(affectedDocuments(documents.list, null)).toHaveLength(1);
  expect(outsideFolders(documents.list, "C:\\f")).toEqual([]);
  expect(outsideFolders(documents.list, "C:\\g")).toEqual(["C:\\f"]);
});

describe("the tree", () => {
  const dir = (path: string): Entry => ({ path, name: path.split("/").at(-1)!, isDir: true });
  const file = (path: string): Entry => ({ ...dir(path), isDir: false });

  function setup() {
    const disk: Record<string, Entry[]> = {
      "/r": [dir("/r/d"), file("/r/a")],
      "/r/d": [dir("/r/d/e")],
      "/r/d/e": [file("/r/d/e/x")],
    };
    const tree: Tree = {
      root: "/r",
      children: structuredClone(disk),
      expanded: { "/r/d": true, "/r/d/e": true },
      selected: "/r/d/e/x",
    };
    const listed: string[] = [];
    const listDir = async (path: string) => {
      listed.push(path);
      if (!disk[path]) throw new Error("gone");
      return disk[path];
    };
    return { disk, tree, listed, listDir };
  }

  test("lists only the folders that a change touches", async () => {
    const { disk, tree, listed, listDir } = setup();
    disk["/r/d/e"] = [file("/r/d/e/x"), file("/r/d/e/y")];
    await refreshTree(tree, listDir, ["/r/d/e/y"]);
    expect(listed).toEqual(["/r/d/e"]);
    expect(tree.children["/r/d/e"]).toHaveLength(2);
    expect(tree.selected).toBe("/r/d/e/x");
  });

  test("forgets a folder that is gone and moves the selection up", async () => {
    const { disk, tree, listDir } = setup();
    disk["/r"] = [file("/r/a")];
    delete disk["/r/d"];
    delete disk["/r/d/e"];
    await refreshTree(tree, listDir, ["/r/d"]);
    expect(Object.keys(tree.children)).toEqual(["/r"]);
    expect(tree.expanded).toEqual({});
    expect(tree.selected).toBeUndefined();
  });

  test("is emptied when the folder itself is gone", async () => {
    const { tree, listDir } = setup();
    for (const key of Object.keys(tree.children)) tree.expanded[key] = false;
    await refreshTree(tree, async () => Promise.reject(await listDir("/no")), null);
    expect(tree.children["/r"]).toEqual([]);
  });
});
