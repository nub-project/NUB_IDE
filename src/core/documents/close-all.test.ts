import { describe, expect, test } from "vitest";
import { close, closeAll, createUntitled, type CloseChoice, type Documents } from "./index";

/** One document per name; the ones starting with "*" have unsaved changes. */
function setup(...names: string[]) {
  const documents: Documents = { list: [], active: undefined, lastId: 0 };
  for (const name of names) {
    const document = createUntitled(documents);
    if (name.startsWith("*")) document.version++;
  }
  return documents;
}

async function run(documents: Documents, choices: CloseChoice[], saves = true) {
  const asked: number[] = [];
  const closed = await closeAll(
    documents,
    async (document) => {
      asked.push(document.id);
      return choices.shift() ?? "cancel";
    },
    async (document) => {
      if (saves) document.savedVersion = document.version;
      return saves;
    },
    (document) => close(documents, document.id),
  );
  return { closed, asked, left: documents.list.map((document) => document.id) };
}

describe("closeAll", () => {
  test("asks only about unsaved documents and closes everything", async () => {
    const documents = setup("a", "*b", "c", "*d");
    expect(await run(documents, ["save", "discard"])).toEqual({
      closed: true,
      asked: [2, 4],
      left: [],
    });
    expect(documents.active).toBeUndefined();
  });

  test("stops at a cancel and keeps the remaining tabs", async () => {
    const documents = setup("a", "*b", "c", "*d");
    expect(await run(documents, ["cancel"])).toEqual({
      closed: false,
      asked: [2],
      left: [2, 3, 4],
    });
  });

  test("stops when a document cannot be saved", async () => {
    const documents = setup("*a", "b");
    expect(await run(documents, ["save"], false)).toEqual({
      closed: false,
      asked: [1],
      left: [1, 2],
    });
  });
});
