import { describe, expect, test } from "vitest";
import {
  cleanWithin,
  close,
  confirmClose,
  createUntitled,
  decode,
  encode,
  isDirty,
  open,
  renamePaths,
  save,
  type Document,
  type DocumentFiles,
  type Documents,
} from "./index";

function setup(initial: Record<string, string> = {}) {
  const disk = new Map(Object.entries(initial));
  const files: DocumentFiles = {
    readFile: async (path) => {
      const contents = disk.get(path);
      if (contents === undefined) throw new Error("not found");
      return contents;
    },
    writeFile: async (path, contents) => {
      if (path.includes("locked")) throw new Error("denied");
      disk.set(path, contents);
    },
  };
  const documents: Documents = { list: [], lastId: 0 };
  return { disk, files, documents };
}

const edit = (document: Document) => document.version++;

describe("format", () => {
  test.each([
    ["LF", "а\nб\n"],
    ["CRLF", "а\r\nб\r\n"],
    ["CR", "а\rб\r"],
    ["BOM and CRLF", "\uFEFFа\r\nб"],
    ["no newline", "а"],
    ["empty", ""],
    ["only a BOM", "\uFEFF"],
  ])("%s survives a round trip", (_, raw) => {
    const { text, mixed, ...format } = decode(raw);
    expect(text).not.toContain("\r");
    expect(text).not.toContain("\uFEFF");
    expect(mixed).toBe(false);
    expect(encode(text, format)).toBe(raw);
  });

  test("mixed line endings are reported and unified to the most frequent one", () => {
    const { text, mixed, ...format } = decode("a\r\nb\r\nc\nd");
    expect(mixed).toBe(true);
    expect(encode(text, format)).toBe("a\r\nb\r\nc\r\nd");
  });
});

describe("documents", () => {
  test("several files are edited and saved, each keeping its format", async () => {
    const { disk, files, documents } = setup({ a: "1\r\n", b: "\uFEFF2\n" });
    const a = (await open(documents, files, "a")).document;
    const b = (await open(documents, files, "b")).document;
    edit(a);
    edit(b);
    expect([isDirty(a), isDirty(b)]).toEqual([true, true]);
    await save(a, files, { text: "one\n", version: a.version }, "a");
    expect([isDirty(a), isDirty(b)]).toEqual([false, true]);
    await save(b, files, { text: "two\n", version: b.version }, "b");
    expect(disk.get("a")).toBe("one\r\n");
    expect(disk.get("b")).toBe("\uFEFFtwo\n");
  });

  test("a file is opened once, also when asked for twice at the same time", async () => {
    const { files, documents } = setup({ "C:\\a.txt": "" });
    const [first, second] = await Promise.all([
      open(documents, files, "C:\\a.txt"),
      open(documents, files, "C:\\a.txt"),
    ]);
    expect(second.document.id).toBe(first.document.id);
    expect((await open(documents, files, "c:/A.TXT")).opened).toBeUndefined();
    expect(documents.list).toHaveLength(1);
  });

  test("a file that cannot be read gets no tab", async () => {
    const { files, documents } = setup();
    await expect(open(documents, files, "no")).rejects.toThrow("not found");
    expect(documents.list).toEqual([]);
  });

  test("a failed save keeps the document dirty and where it was", async () => {
    const { files, documents } = setup({ a: "" });
    const { document } = await open(documents, files, "a");
    edit(document);
    await expect(
      save(document, files, { text: "x", version: document.version }, "locked"),
    ).rejects.toThrow("denied");
    expect(isDirty(document)).toBe(true);
    expect(document.path).toBe("a");
  });

  test("typing while a save is running leaves the document dirty", async () => {
    const { files, documents } = setup();
    const document = createUntitled(documents);
    edit(document);
    const saving = save(document, files, { text: "x", version: document.version }, "a");
    edit(document);
    await saving;
    expect(isDirty(document)).toBe(true);
    expect(document.untitled).toBeUndefined();
  });

  test("new files take the lowest free number", () => {
    const { documents } = setup();
    const first = createUntitled(documents);
    expect(createUntitled(documents).untitled).toBe(2);
    close(documents, first.id);
    expect(createUntitled(documents).untitled).toBe(1);
  });

  test("renaming a folder moves its documents and deleting keeps unsaved ones", async () => {
    const { files, documents } = setup({ "d/a": "", "d/b": "", dd: "" });
    for (const path of ["d/a", "d/b", "dd"]) await open(documents, files, path);
    renamePaths(documents, "d", "e");
    expect(documents.list.map((document) => document.path)).toEqual(["e/a", "e/b", "dd"]);
    edit(documents.list[0]!);
    expect(cleanWithin(documents, "e").map((document) => document.path)).toEqual(["e/b"]);
  });
});

describe("closing", () => {
  function dirtyPair() {
    const { documents } = setup();
    const pair = [createUntitled(documents), createUntitled(documents)];
    pair.forEach(edit);
    return pair;
  }
  const saved = async (document: Document) => {
    document.savedVersion = document.version;
    return true;
  };

  test("asks only about unsaved documents", async () => {
    const { documents } = setup();
    const clean = createUntitled(documents);
    const fail = () => Promise.reject(new Error("asked"));
    expect(await confirmClose([clean], fail, saved)).toBe(true);
  });

  test("saves or discards as chosen", async () => {
    const pair = dirtyPair();
    const choose = async (document: Document) => (document === pair[0] ? "save" : "discard");
    expect(await confirmClose(pair, choose, saved)).toBe(true);
    expect(pair.map(isDirty)).toEqual([false, true]);
  });

  test("stops on cancel", async () => {
    expect(await confirmClose(dirtyPair(), async () => "cancel", saved)).toBe(false);
  });

  test("stops at a failed or cancelled save", async () => {
    let asked = 0;
    const choose = async () => (asked++, "save" as const);
    expect(await confirmClose(dirtyPair(), choose, async () => false)).toBe(false);
    expect(asked).toBe(1);
  });

  test("stops when the document changed while it was saved", async () => {
    const save = async () => true;
    expect(await confirmClose(dirtyPair(), async () => "save", save)).toBe(false);
  });
});

test("a picture is opened without reading it as text", async () => {
  const documents = { list: [], lastId: 0 };
  const read: string[] = [];
  const files = {
    readFile: async () => Promise.reject(new Error("binary")),
    writeFile: async () => {},
    readImage: async (path: string) => (read.push(path), "blob:1"),
  };
  const { document, opened } = await open(documents, files, "a/Logo.PNG");
  expect(opened).toBeUndefined();
  expect(document.image).toBe("blob:1");
  expect((await open(documents, files, "a/Logo.PNG")).document).toBe(document);
  expect(read).toEqual(["a/Logo.PNG"]);
});
