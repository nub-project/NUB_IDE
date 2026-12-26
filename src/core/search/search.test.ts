import { describe, expect, test } from "vitest";
import {
  latestOnly,
  replaceInFolder,
  type OpenFile,
  type Replaced,
  type Replacement,
} from "./index";

const request: Replacement = {
  root: "/folder",
  query: { text: "a", caseSensitive: false, wholeWord: false, regex: false },
  replacement: "b",
};

const edit = { line: 1, column: 1, endColumn: 2, text: "b" };

function setup(result: Partial<Replaced> = {}) {
  const writes: boolean[] = [];
  const applied: number[] = [];
  const file: OpenFile = { id: 1, path: "/folder/open.txt", text: "a", version: 1 };
  const current = { version: 1 as number | undefined };
  const io = {
    replace: async (_: Replacement, __: OpenFile[], write: boolean): Promise<Replaced> => {
      writes.push(write);
      return { matches: 3, files: 2, open: [{ id: 1, edits: [edit] }], failed: [], ...result };
    },
  };
  const editor = {
    openFiles: () => [{ ...file, version: current.version ?? 1 }],
    version: () => current.version,
    apply: (id: number) => applied.push(id),
  };
  return { io, editor, writes, applied, current };
}

describe("replacing in a folder", () => {
  test("counts first and then writes and changes the open documents", async () => {
    const { io, editor, writes, applied } = setup();
    let counted: number | undefined;
    const done = await replaceInFolder(io, editor, request, async (found) => {
      counted = found.matches;
      expect([writes, applied]).toEqual([[false], []]);
      return true;
    });
    expect([counted, done?.matches, done?.failed]).toEqual([3, 3, []]);
    expect([writes, applied]).toEqual([[false, true], [1]]);
  });

  test("changes nothing when cancelled", async () => {
    const { io, editor, writes, applied } = setup();
    expect(await replaceInFolder(io, editor, request, async () => false)).toBeUndefined();
    expect([writes, applied]).toEqual([[false], []]);
  });

  test("does not ask when there is nothing to replace", async () => {
    const { io, editor, writes } = setup({ matches: 0, files: 0, open: [] });
    await replaceInFolder(io, editor, request, async () => expect.unreachable());
    expect(writes).toEqual([false]);
  });

  test("leaves a document that changed while its edits were computed", async () => {
    const { io, editor, applied, current } = setup();
    const replace = io.replace;
    io.replace = async (...args) => {
      const result = await replace(...args);
      if (args[2]) current.version = 2;
      return result;
    };
    const done = await replaceInFolder(io, editor, request, async () => true);
    expect(applied).toEqual([]);
    expect([done?.matches, done?.files, done?.failed]).toEqual([2, 1, ["/folder/open.txt"]]);
  });
});

describe("latest only", () => {
  function start() {
    const asked: string[] = [];
    const answers: (() => void)[] = [];
    const published: string[] = [];
    const ask = latestOnly(
      (request: string) =>
        new Promise<string>((resolve, reject) => {
          asked.push(request);
          answers.push(() => (request === "bad" ? reject(new Error()) : resolve(request)));
        }),
      (request, outcome) => published.push(`${request} ${outcome.status}`),
    );
    const answer = async () => {
      answers.shift()!();
      await new Promise((resolve) => setTimeout(resolve));
    };
    return { ask, answer, asked, published };
  }

  test("skips what was overtaken while another request ran", async () => {
    const { ask, answer, asked, published } = start();
    void ask("a");
    void ask("b");
    void ask("c");
    await answer();
    await answer();
    expect(asked).toEqual(["a", "c"]);
    expect(published).toEqual(["c fulfilled"]);
  });

  test("publishes a failure and goes on", async () => {
    const { ask, answer, published } = start();
    void ask("bad");
    await answer();
    void ask("d");
    await answer();
    expect(published).toEqual(["bad rejected", "d fulfilled"]);
  });

  test("forgets a request that was withdrawn", async () => {
    const { ask, answer, published } = start();
    void ask("a");
    void ask(undefined);
    await answer();
    expect(published).toEqual([]);
  });
});
