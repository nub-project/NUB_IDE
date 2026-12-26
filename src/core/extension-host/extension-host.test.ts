import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Extension } from "../extensions";
import { keybindings, matchKeybinding, parseKey } from "../keybindings";
import { contributedCommands, createExtensionHost, type Host } from "./index";

const example = import.meta.glob<string>("/docs/extensions/examples/word-tools/*", {
  query: "?raw",
  import: "default",
  eager: true,
});
const exampleFile = (name: string) => example[`/docs/extensions/examples/word-tools/${name}`]!;

function extension(name: string, commands: string[] = [`${name}.run`], rest = {}): Extension {
  return {
    name,
    version: "1.0.0",
    main: `${name}/main.js`,
    folder: name,
    root: "user",
    enabled: true,
    messages: {},
    contributes: { commands: commands.map((command) => ({ command, title: command })) },
    ...rest,
  } as Extension;
}

/** Runs a script the way a worker would, on a scope of its own. */
function run(script: string, toHost: (message: unknown) => void) {
  const listeners: ((event: { data: unknown }) => void)[] = [];
  let alive = true;
  const prototype = { fetch: () => undefined, navigator: {} };
  const scope = Object.assign(Object.create(prototype), {
    postMessage: (message: unknown) =>
      queueMicrotask(() => alive && toHost(structuredClone(message))),
    addEventListener: (type: string, listener: (event: { data: unknown }) => void) => {
      if (type === "message") listeners.push(listener);
    },
  });
  // The script names `self` and, in the extension, `nub`.
  new Function("scope", `with (scope) { const self = scope; ${script} }`)(scope);
  return {
    scope,
    prototype,
    post: (data: unknown) =>
      queueMicrotask(() => alive && listeners.forEach((listener) => listener({ data }))),
    terminate: () => void (alive = false),
  };
}

function setUp(source: string, overrides: Partial<Host> = {}) {
  const workers: ReturnType<typeof run>[] = [];
  const fake = {
    read: vi.fn(async () => source),
    spawn: vi.fn(
      (script: string, receive: (message: unknown) => void, _fail: (why: string) => void) => {
        const worker = run(script, receive);
        workers.push(worker);
        return worker;
      },
    ),
    message: vi.fn(),
    pick: vi.fn(async (items: string[]) => items[1]),
    editor: vi.fn(() => ({
      document: 1,
      version: 3,
      path: undefined,
      language: "plaintext",
      text: "one два\nthree",
      selection: { start: { line: 1, column: 5 }, end: { line: 2, column: 3 } },
    })),
    edit: vi.fn(),
    settings: vi.fn(() => ({})),
    status: vi.fn(),
    report: vi.fn(),
  } satisfies Host;
  const host = Object.assign(fake, overrides);
  return { host, workers, extensions: createExtensionHost(host) };
}

const settle = () => vi.advanceTimersByTimeAsync(1);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the example extension", () => {
  const sample = () => {
    const manifest = JSON.parse(exampleFile("extension.json"));
    return extension(manifest.name, [], { contributes: manifest.contributes });
  };

  test("starts on the first command and edits the selection", async () => {
    const { host, extensions } = setUp(exampleFile("main.js"));
    extensions.update([sample()]);
    expect(host.spawn).not.toHaveBeenCalled();
    await extensions.execute("wordTools.uppercase");
    await settle();
    expect(host.edit).toHaveBeenCalledWith(1, 3, [
      { start: { line: 1, column: 5 }, end: { line: 2, column: 3 }, text: "ДВА\nTH" },
    ]);
    await extensions.execute("wordTools.count");
    expect(host.spawn).toHaveBeenCalledTimes(1);
    expect(host.report).not.toHaveBeenCalled();
  });

  test("shows a status bar item, and updates it on save", async () => {
    const { host, extensions } = setUp(exampleFile("main.js"));
    extensions.update([sample()]);
    await extensions.execute("wordTools.count");
    await settle();
    expect(host.status).toHaveBeenLastCalledWith([
      expect.objectContaining({ text: "Words: 3", command: "wordTools.count" }),
    ]);
    host.status.mockClear();
    extensions.didSave({ path: "a.txt", language: "plaintext" });
    await settle();
    expect(host.status).toHaveBeenCalled();
  });
});

describe("the worker", () => {
  test("cannot send messages of its own making", async () => {
    const { workers, extensions } = setUp("");
    extensions.update([extension("a", [])]);
    await settle();
    expect(workers[0]!.scope.postMessage).toBeUndefined();
  });

  test.each(["unsolicited pongs", "uncaught errors"])(
    "is ended for a flood of %s",
    async (kind) => {
      const { host, workers, extensions } = setUp("");
      extensions.update([extension("a", [])]);
      await settle();
      const [, receive, fail] = host.spawn.mock.calls[0]!;
      const terminate = vi.spyOn(workers[0]!, "terminate");
      for (let sent = 0; sent < 1000; sent++) {
        if (kind === "uncaught errors") fail("x");
        else receive({ type: "pong" });
      }
      expect(terminate).toHaveBeenCalledTimes(1);
      expect(host.report.mock.calls.length).toBeLessThanOrEqual(501);
    },
  );

  test("is left without the network at every level", async () => {
    const { workers, extensions } = setUp("");
    extensions.update([extension("a", [])]);
    await settle();
    expect(workers[0]!.scope.fetch).toBeUndefined();
    expect(workers[0]!.scope.navigator).toBeUndefined();
    expect(workers[0]!.prototype).not.toHaveProperty("fetch");
  });

  test("gets an answer for the pick, the message and its own settings", async () => {
    const source = `nub.commands.register("a.run", async () => {
      const picked = await nub.window.showQuickPick(["x", "y"]);
      nub.window.showMessage(picked + await nub.settings.get("a.size") +
        await nub.settings.get("other.secret"));
    });`;
    const { host, extensions } = setUp(source, { settings: () => ({ "other.secret": "s" }) });
    const contributes = {
      commands: [{ command: "a.run", title: "Run" }],
      configuration: { properties: { "a.size": { type: "number", default: 7 } } },
    };
    extensions.update([extension("a", [], { contributes })]);
    await extensions.execute("a.run");
    await settle();
    expect(host.message).toHaveBeenCalledWith("a", "y7undefined");
  });

  test("is told why an edit was refused", async () => {
    const source = `nub.commands.register("a.run", async () => {
      const editor = await nub.editor.getActive();
      await editor.edit([]).catch((error) => nub.window.showMessage(error.message));
    });`;
    const edit = () => {
      throw new Error("stale");
    };
    const { host, extensions } = setUp(source, { edit });
    extensions.update([extension("a")]);
    await extensions.execute("a.run");
    await settle();
    expect(host.message).toHaveBeenCalledWith("a", "stale");
  });

  test.each([
    ["throws", `nub.commands.register("a.run", () => { throw new Error("boom") })`, "boom"],
    ["registers nothing", "", "a.run"],
    [
      "sends a bad range",
      `nub.commands.register("a.run", async () => {
        const editor = await nub.editor.getActive();
        await editor.edit([{ start: { line: 0, column: 1 } }]);
      })`,
      "invalid argument",
    ],
    [
      "points its status item at a command of the editor",
      `nub.commands.register("a.run", () =>
        nub.window.setStatusBarItem({ text: "x", command: "explorer.delete" }))`,
      "invalid argument",
    ],
  ])("that %s is reported", async (_, source, message) => {
    const { host, extensions } = setUp(source);
    extensions.update([extension("a")]);
    await extensions.execute("a.run");
    await settle();
    expect(host.report).toHaveBeenCalledWith(expect.stringContaining(message));
  });

  const status = `nub.window.setStatusBarItem({ text: "on" })`;

  test("that stops answering is ended, and the next command starts another", async () => {
    const { host, workers, extensions } = setUp(status);
    extensions.update([extension("a")]);
    await extensions.execute("a.run");
    await settle();
    const terminate = vi.spyOn(workers[0]!, "terminate");
    // A loop: nothing that is posted to it is ever handled.
    workers[0]!.post = () => undefined;
    await vi.advanceTimersByTimeAsync(9000);
    expect(terminate).toHaveBeenCalled();
    expect(host.status).toHaveBeenLastCalledWith([]);
    expect(host.report).toHaveBeenCalledWith(expect.stringContaining("stopped responding"));
    await extensions.execute("a.run");
    expect(workers).toHaveLength(2);
  });

  test("that answers is kept", async () => {
    const { host, extensions } = setUp(status);
    extensions.update([extension("a", [])]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(host.report).not.toHaveBeenCalled();
  });

  test("that floods the editor is ended, and the rest it sent is ignored", async () => {
    const { host, extensions } = setUp(
      `for (let i = 0; i < 2000; i++) nub.window.showMessage("x")`,
    );
    extensions.update([extension("a", [])]);
    await settle();
    expect(host.message.mock.calls.length).toBeLessThanOrEqual(500);
    expect(host.report).toHaveBeenCalledTimes(1);
  });

  test("whose script does not load is ended", async () => {
    let fail!: (why: string) => void;
    const terminate = vi.fn();
    const { host, extensions } = setUp("(", {
      spawn: (_script, _receive, onError) => {
        fail = onError;
        return { post: vi.fn(), terminate };
      },
    });
    extensions.update([extension("a", [])]);
    await settle();
    fail("SyntaxError");
    expect(terminate).toHaveBeenCalled();
    expect(host.report).toHaveBeenCalledWith(expect.stringContaining("SyntaxError"));
  });
});

describe("when the extensions change", () => {
  test("only what was removed or disabled is stopped", async () => {
    let signal: AbortSignal | undefined;
    const source = `nub.window.setStatusBarItem({ text: "on" }); nub.window.showQuickPick([])`;
    const { host, workers, extensions } = setUp(source, {
      pick: (_items, _placeholder, given) => {
        signal = given;
        return new Promise(() => undefined);
      },
    });
    extensions.update([extension("a", [])]);
    await settle();
    extensions.update([extension("a", [], { displayName: "Інша назва" })]);
    await settle();
    expect(workers).toHaveLength(1);
    expect(signal?.aborted).toBe(false);
    extensions.update([extension("a", [], { enabled: false })]);
    expect(signal?.aborted).toBe(true);
    expect(host.status).toHaveBeenLastCalledWith([]);
  });

  test("a removed extension is not started by a source read too late", async () => {
    const { host, extensions } = setUp("");
    extensions.update([extension("a")]);
    const running = extensions.execute("a.run");
    extensions.update([]);
    await running;
    expect(host.spawn).not.toHaveBeenCalled();
  });
});

describe("contributed commands", () => {
  test("never take a name that is taken", () => {
    const [a, b] = [extension("a"), extension("b")];
    const command = (id: string, owner: Extension) => ({
      command: id,
      title: "T",
      category: "C",
      extension: owner,
    });
    const found = contributedCommands(
      {
        commands: [command("x", a), command("x", b), command("file.save", b)],
        keybindings: [
          { command: "x", key: "ctrl+alt+x", extension: { ...a } },
          { command: "x", key: "ctrl+alt+y", extension: b },
          { command: "file.save", key: "ctrl+k ctrl+s", extension: b },
        ],
      },
      (id) => id === "file.save",
    );
    expect(found.commands).toEqual([{ id: "x", title: "C: T" }]);
    expect(found.keybindings).toEqual([expect.objectContaining({ command: "x", code: "KeyX" })]);
    expect(found.problems).toHaveLength(3);
  });

  test.each([
    ["ctrl+shift+u", { code: "KeyU", ctrl: true, shift: true, alt: false }],
    ["Alt+1", { code: "Digit1", ctrl: false, shift: false, alt: true }],
    ["f5", { code: "F5", ctrl: false, shift: false, alt: false }],
    ["ctrl+`", { code: "Backquote", ctrl: true, shift: false, alt: false }],
    ["u", undefined],
    ["shift+u", undefined],
    ["cmd+u", undefined],
    ["ctrl+k ctrl+s", undefined],
    ["ctrl+constructor", undefined],
  ])("read the key %s", (key, expected) => {
    expect(parseKey(key)).toEqual(expected);
  });

  test("are not fired by AltGr", () => {
    const bindings = [...keybindings, { command: "x", ...parseKey("ctrl+alt+u")! }];
    const stroke = { code: "KeyU", ctrlKey: true, altKey: true, shiftKey: false, metaKey: false };
    expect(matchKeybinding(bindings, stroke)?.command).toBe("x");
    const altGr = { ...stroke, getModifierState: (key: string) => key === "AltGraph" };
    expect(matchKeybinding(bindings, altGr)).toBeUndefined();
  });
});
