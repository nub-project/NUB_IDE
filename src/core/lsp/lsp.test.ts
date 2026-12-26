import { describe, expect, it } from "vitest";
import {
  createLanguageServers,
  fromFileUri,
  isOlder,
  toCompletions,
  toEdits,
  toFileUri,
  toHover,
  toLocations,
  toMarkers,
  toPosition,
  toRange,
  toSymbols,
  versionIn,
  type OpenDocument,
  type ServerEvent,
  type ServerHost,
  type ServerSpec,
  type Workspace,
} from ".";

const spec: ServerSpec = {
  language: "toy",
  command: "toy-server",
  args: ["lsp"],
  pathSetting: "toy.path",
  minVersion: "2.1.0",
};

const at = (line: number, start: number, end: number) => ({
  start: { line, character: start },
  end: { line, character: end },
});

/** A server that reports every `помилка` in a document and answers hover. */
function fakeServer({ output = "toy 2.10.0", missing = false, silent = false } = {}) {
  const received: { id?: number; method?: string; params: any; error?: unknown }[] = [];
  const started: { path: string; args: string[] }[] = [];
  const versions: (string[] | undefined)[] = [];
  let emit: (event: ServerEvent) => void = () => undefined;
  let stops = 0;
  const reply = (message: object) =>
    emit({ kind: "message", body: JSON.stringify({ jsonrpc: "2.0", ...message }) });
  function publish(uri: string, text: string) {
    const diagnostics = text.split("\n").flatMap((line, row) => {
      const column = line.indexOf("помилка");
      return column < 0 ? [] : [{ range: at(row, column, column + 7), message: "Помилка" }];
    });
    reply({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics } });
  }
  const host: ServerHost = {
    async find(command, configured, versionArgs) {
      versions.push(versionArgs);
      return missing ? null : { path: configured ?? `/bin/${command}`, output };
    },
    async start(path, args, on) {
      started.push({ path, args });
      emit = on;
      return {
        async send(body) {
          const message = JSON.parse(body);
          received.push(message);
          const { id, method, params } = message;
          if (silent) return;
          if (method === "initialize") {
            reply({ id, result: { capabilities: { hoverProvider: true } } });
          } else if (method === "textDocument/didOpen") {
            publish(params.textDocument.uri, params.textDocument.text);
          } else if (method === "textDocument/didChange") {
            publish(params.textDocument.uri, params.contentChanges[0].text);
          } else if (method === "textDocument/hover") {
            reply({ id, result: { contents: `${params.position.character}` } });
          }
        },
        async stop() {
          stops++;
        },
      };
    },
  };
  return {
    host,
    received,
    started,
    versions,
    reply,
    stops: () => stops,
    crash: (detail: string) => emit({ kind: "exit", detail }),
    methods: () => received.map((message) => message.method),
  };
}

function setup(server = fakeServer()) {
  const markers = new Map<number, ReturnType<typeof toMarkers>>();
  const reports: string[] = [];
  const providers: string[] = [];
  const servers = createLanguageServers(server.host, {
    ready(language) {
      providers.push(language);
      return () => providers.splice(providers.indexOf(language), 1);
    },
    diagnostics: (id, found) => markers.set(id, found),
    report: (message) => reports.push(message),
  });
  const texts = new Map<number, { text: string; version: number }>();
  const document = (id: number, text: string, path = `C:\\Проєкт\\${id}.toy`): OpenDocument => {
    texts.set(id, { text, version: 1 });
    return { id, path, name: `Untitled-${id}`, language: "toy", content: () => texts.get(id) };
  };
  const workspace = (documents: OpenDocument[], settings = {}): Workspace => ({
    documents,
    specs: [spec],
    settings,
    root: "C:\\Проєкт",
  });
  return { server, servers, markers, reports, providers, texts, document, workspace };
}

// Every step of the client and the fake server is a microtask.
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("language servers", () => {
  it("starts a server only for an open document of its language", async () => {
    const { server, servers, document, workspace } = setup();
    servers.update(workspace([{ ...document(1, ""), language: "other" }]));
    await settle();
    expect(server.started).toEqual([]);

    servers.update(workspace([document(2, "текст"), document(3, "")]));
    await settle();
    expect(server.started).toEqual([{ path: "/bin/toy-server", args: ["lsp"] }]);
    expect(server.versions).toEqual([["--version"]]);
    expect(server.methods()).toEqual([
      "initialize",
      "initialized",
      "textDocument/didOpen",
      "textDocument/didOpen",
    ]);
    expect(server.received[0]!.params.rootUri).toBe(
      "file:///C:/%D0%9F%D1%80%D0%BE%D1%94%D0%BA%D1%82",
    );
  });

  it("shows diagnostics at UTF-16 columns and follows changes", async () => {
    const { servers, markers, texts, document, workspace } = setup();
    servers.update(workspace([document(1, "друк 🙂 помилка")]));
    await settle();
    // The emoji is two units: "друк " is five, then 🙂 and a space.
    expect(markers.get(1)).toMatchObject([
      { startLineNumber: 1, startColumn: 9, endColumn: 16, severity: 8, message: "Помилка" },
    ]);

    texts.set(1, { text: "гаразд", version: 2 });
    servers.change(1);
    await settle();
    expect(markers.get(1)).toEqual([]);
  });

  it("asks about the text it has just sent", async () => {
    const { server, servers, texts, document, workspace } = setup();
    servers.update(workspace([document(1, "а")]));
    await settle();
    texts.set(1, { text: "аб 🙂в", version: 2 });
    servers.change(1);
    const session = servers.session(1)!;
    const hover = await session.request("textDocument/hover", {
      textDocument: { uri: session.uri },
      position: toPosition({ lineNumber: 1, column: 6 }),
    });
    expect(hover).toEqual({ contents: "5" });
    expect(server.methods().slice(-2)).toEqual(["textDocument/didChange", "textDocument/hover"]);
  });

  it("matches diagnostics for a re-spelt URI", async () => {
    const { server, servers, markers, document, workspace } = setup();
    servers.update(workspace([document(1, "", "C:\\a b\\x.toy")]));
    await settle();
    const uri = "file:///c%3A/a%20b/x.toy";
    server.reply({
      method: "textDocument/publishDiagnostics",
      params: { uri, diagnostics: [{ range: at(0, 0, 1), message: "m", severity: 2 }] },
    });
    expect(markers.get(1)).toMatchObject([{ severity: 4 }]);
  });

  it("keeps the server when only the descriptive part of its spec changes", async () => {
    const { server, servers, markers, document, workspace } = setup();
    const open = document(1, "помилка");
    servers.update(workspace([open]));
    await settle();
    const translated = { ...spec, extension: { description: "Мова" } };
    servers.update({ ...workspace([open]), specs: [translated] });
    await settle();
    expect(server.started).toHaveLength(1);
    expect(markers.get(1)).toHaveLength(1);
  });

  it("closes a document that is closed or renamed", async () => {
    const { server, servers, markers, document, workspace } = setup();
    servers.update(workspace([document(1, "помилка")]));
    await settle();
    servers.update(workspace([document(1, "помилка", "C:\\new.toy")]));
    await settle();
    expect(server.methods().slice(-2)).toEqual(["textDocument/didClose", "textDocument/didOpen"]);
    servers.update(workspace([]));
    await settle();
    expect(server.methods().at(-1)).toBe("textDocument/didClose");
    expect(markers.get(1)).toEqual([]);
    expect(servers.session(1)).toBeUndefined();
  });

  it("answers the requests of a server", async () => {
    const { server, servers, document, workspace } = setup();
    servers.update(workspace([document(1, "")]));
    await settle();
    server.reply({ id: 7, method: "workspace/configuration", params: { items: [{}, {}] } });
    server.reply({ id: 8, method: "workspace/applyEdit", params: {} });
    await settle();
    expect(server.received.slice(-2)).toMatchObject([
      { id: 7, result: [null, null] },
      { id: 8, error: { code: -32601 } },
    ]);
  });

  it("reports a missing server once and tries again when its setting changes", async () => {
    const context = setup(fakeServer({ missing: true }));
    const { server, servers, reports, document, workspace } = context;
    const documents = [document(1, ""), document(2, "")];
    servers.update(workspace(documents));
    await settle();
    servers.update(workspace(documents));
    await settle();
    expect(reports).toEqual([
      "The language server “toy-server” was not found. Install it or set toy.path in Settings.",
    ]);
    servers.update(workspace(documents, { "toy.path": "/opt/toy" }));
    await settle();
    expect(reports[1]).toContain("“/opt/toy” was not found");
    expect(server.started).toEqual([]);
  });

  it("says again why there is no server when another document is opened", async () => {
    const { servers, reports, document, workspace } = setup(fakeServer({ missing: true }));
    const first = document(1, "");
    servers.update(workspace([first]));
    await settle();
    servers.update(workspace([]));
    servers.update(workspace([document(2, "")]));
    expect(reports).toHaveLength(2);
    expect(reports[1]).toBe(reports[0]);
  });

  it("refuses a server that is too old or does not tell its version", async () => {
    for (const [output, expected] of [
      ["toy 2.0.9", "is version 2.0.9; 2.1.0 or later is needed"],
      ["toy", "could not be read"],
    ] as const) {
      const { server, servers, reports, document, workspace } = setup(fakeServer({ output }));
      servers.update(workspace([document(1, "")]));
      await settle();
      expect(reports.join()).toContain(expected);
      expect(server.started).toEqual([]);
    }
  });

  it("reports a crash and removes what the server showed", async () => {
    const { server, servers, markers, reports, providers, document, workspace } = setup();
    servers.update(workspace([document(1, "помилка")]));
    await settle();
    const pending = servers.session(1)!.request("textDocument/definition", {});
    server.crash("boom");
    await expect(pending).rejects.toThrow();
    expect(reports).toEqual(["The language server “toy-server” stopped unexpectedly. boom"]);
    expect(markers.get(1)).toEqual([]);
    expect(providers).toEqual([]);
    expect(servers.session(1)).toBeUndefined();
  });

  it("reports a crash during initialization once", async () => {
    const context = setup(fakeServer({ silent: true }));
    const { server, servers, reports, document, workspace } = context;
    servers.update(workspace([document(1, "")]));
    await settle();
    server.crash("boom");
    await settle();
    expect(reports).toEqual(["The language server “toy-server” stopped unexpectedly. boom"]);
  });

  it("restarts without a report when the setting changes", async () => {
    const { server, servers, reports, providers, document, workspace } = setup();
    const documents = [document(1, "")];
    servers.update(workspace(documents));
    await settle();
    servers.update(workspace(documents, { "toy.path": "/opt/toy" }));
    await settle();
    expect(server.stops()).toBe(1);
    expect(server.started.map((start) => start.path)).toEqual(["/bin/toy-server", "/opt/toy"]);
    expect(providers).toEqual(["toy"]);
    expect(reports).toEqual([]);
  });
});

describe("protocol", () => {
  it("counts positions from one", () => {
    expect(toPosition({ lineNumber: 3, column: 5 })).toEqual({ line: 2, character: 4 });
    expect(toRange(at(2, 4, 6))).toEqual({
      startLineNumber: 3,
      startColumn: 5,
      endLineNumber: 3,
      endColumn: 7,
    });
  });

  it("converts paths to URIs and back", () => {
    for (const [path, uri] of [
      ["C:\\a b\\ї#.toy", "file:///C:/a%20b/%D1%97%23.toy"],
      ["/home/a b/x.toy", "file:///home/a%20b/x.toy"],
      ["\\\\host\\share\\x.toy", "file://host/share/x.toy"],
    ] as const) {
      expect(toFileUri(path)).toBe(uri);
      expect(fromFileUri(uri)).toBe(path);
    }
    expect(fromFileUri("untitled:Untitled-1")).toBeUndefined();
  });

  it("compares versions by their numbers", () => {
    expect(versionIn("tool 4.10.0 (x86)")).toBe("4.10.0");
    expect(versionIn("build 7, release 1.2", String.raw`release (\S+)`)).toBe("1.2");
    expect(isOlder("4.9.0", "4.10.0")).toBe(true);
    expect(isOlder("4.10.0", "4.10.0")).toBe(false);
    expect(isOlder("1.1", "1.1.0")).toBe(false);
    expect(isOlder("1.0", "1.1.0")).toBe(true);
  });

  it("reads every shape of a hover", () => {
    expect(toHover(null)).toBeUndefined();
    expect(toHover({ contents: "" })).toBeUndefined();
    expect(toHover({ contents: ["**a**", { language: "toy", value: "b" }] })?.contents).toEqual([
      { value: "**a**" },
      { value: "```toy\nb\n```" },
    ]);
    expect(toHover({ contents: { kind: "plaintext", value: "a_b" } })?.contents).toEqual([
      { value: "a\\_b" },
    ]);
  });

  it("reads locations and edits", () => {
    const location = { uri: "file:///x", range: at(0, 1, 2) };
    const link = { targetUri: "file:///y", targetSelectionRange: at(1, 0, 1) };
    expect(toLocations(null)).toEqual([]);
    expect(toLocations(location)).toEqual([{ uri: "file:///x", range: toRange(location.range) }]);
    expect(toLocations([link])[0]!.uri).toBe("file:///y");
    expect(toEdits([{ range: at(0, 0, 1), newText: "ї" }])).toEqual([
      { range: toRange(at(0, 0, 1)), text: "ї" },
    ]);
  });

  it("reads completions", () => {
    const items = [
      { label: "a" },
      {
        label: "b",
        kind: 3,
        insertTextFormat: 2,
        textEdit: { newText: "b()", range: at(0, 0, 1) },
      },
    ];
    expect(toCompletions({ items })).toMatchObject([
      { kind: "Text", insertText: "a", snippet: false, range: undefined },
      { kind: "Function", insertText: "b()", snippet: true, range: { endColumn: 2 } },
    ]);
  });

  it("reads nested and flat symbols", () => {
    const child = { name: "b", kind: 6, range: at(1, 0, 1), selectionRange: at(1, 0, 1) };
    const nested = { name: "a", kind: 5, range: at(0, 0, 9), children: [child] };
    expect(toSymbols([nested])).toMatchObject([
      { name: "a", kind: 4, children: [{ name: "b", kind: 5 }] },
    ]);
    const flat = { name: "c", kind: 13, location: { uri: "file:///x", range: at(2, 0, 1) } };
    expect(toSymbols([flat])).toMatchObject([{ name: "c", range: { startLineNumber: 3 } }]);
  });
});
