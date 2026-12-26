import { expect, test, vi } from "vitest";
import { contributedCommands } from "../extension-host";
import { loadExtensions } from "../extensions";
import { recordFiles } from "../extensions/record-files";
import { loadHighlighting } from "../highlight";
import en from "../i18n/en.json";
import { loadMessages } from "../i18n/packs";
import { codeOf, inspect } from "../install";
import { createLanguageServers, type ServerHost } from "../lsp";

const root = "/docs/extensions/examples";

const examples = import.meta.glob<string>("/docs/extensions/examples/**/*", {
  query: "?raw",
  import: "default",
  eager: true,
});
const builtIn = import.meta.glob<string>("/extensions/**/*", {
  query: "?raw",
  import: "default",
  eager: true,
});

type Send = (message: object) => void;
type Server = { createServer(send: Send): (message: unknown) => void };
const [server] = Object.values(
  import.meta.glob<Server>("/docs/extensions/examples/checklist-server/language.js", {
    eager: true,
  }),
);

const files = recordFiles({ ...builtIn, ...examples });

const folders = Object.keys(examples)
  .filter((path) => path.endsWith("/extension.json"))
  .map((path) => path.slice(0, -"/extension.json".length));

async function load(locale = "en") {
  const registry = await loadExtensions(files, ["/extensions", root], locale);
  expect(registry.problems).toEqual([]);
  return registry;
}

const packageOf = (folder: string) =>
  Object.entries(examples)
    .filter(([path]) => path.startsWith(`${folder}/`))
    .map(([path, text]) => ({
      path: path.slice(folder.length + 1),
      bytes: new TextEncoder().encode(text),
    }));

test("every example passes the check made before an install", async () => {
  const runsCode: string[] = [];
  for (const folder of folders) {
    const extension = await inspect(packageOf(folder));
    if (codeOf(extension)) runsCode.push(extension.name);
  }
  expect(folders).toHaveLength(4);
  expect(runsCode.sort()).toEqual(["checklist", "word-tools"]);
});

test("the examples load beside the built-in extensions", async () => {
  for (const locale of ["en", "uk"]) await load(locale);
  const { contributions } = await load();
  const highlighting = await loadHighlighting(files, contributions);
  expect(highlighting.problems).toEqual([]);
  expect(contributedCommands(contributions, () => false).problems).toEqual([]);

  const theme = highlighting.themes.find(({ id }) => id === "blueprint")!;
  expect(theme.theme.colors["editor.background"]).toBe("#0f2a43");
  const lines = highlighting.highlighter.codeToTokensBase(
    examples[`${root}/checklist/sample.todo`]!,
    {
      lang: "checklist",
      theme: theme.name,
    },
  );
  expect(new Set(lines.flat().map(({ color }) => color)).size).toBeGreaterThan(2);
  expect(highlighting.snippets.get("checklist")).not.toHaveLength(0);
  expect(highlighting.configurations.get("checklist")).toHaveProperty("onEnterRules");
});

test("the language pack translates strings that exist, with their placeholders", async () => {
  const { contributions } = await load();
  const { messages, problems } = await loadMessages(files, contributions.localizations, "de");
  expect(problems).toEqual([]);
  const placeholders = (text = "") => (text.match(/\{\w+\}/g) ?? []).sort();
  const english: Record<string, string> = en;
  expect(Object.keys(messages)).not.toHaveLength(0);
  for (const [key, text] of Object.entries(messages)) {
    expect(english, key).toHaveProperty([key]);
    expect(placeholders(text), key).toEqual(placeholders(english[key]));
  }
});

test("the example language server answers the editor's client", async () => {
  const { contributions } = await load();
  const spec = contributions.languageServers.find(({ language }) => language === "checklist")!;
  const host: ServerHost = {
    find: async (command) => ({ path: command, output: "checklist 1.0.0\n" }),
    async start(_path, _args, on) {
      const handle = server!.createServer((message) =>
        on({ kind: "message", body: JSON.stringify(message) }),
      );
      return { send: async (body) => handle(JSON.parse(body)), stop: async () => undefined };
    },
  };
  const editor = { ready: vi.fn(() => () => undefined), diagnostics: vi.fn(), report: vi.fn() };
  const servers = createLanguageServers(host, editor);
  const text = examples[`${root}/checklist/sample.todo`]!;
  servers.update({
    documents: [
      {
        id: 1,
        path: undefined,
        name: "sample.todo",
        language: "checklist",
        content: () => ({ text, version: 1 }),
      },
    ],
    specs: [spec],
    settings: {},
    root: undefined,
  });

  await vi.waitFor(() => expect(editor.diagnostics).toHaveBeenCalled());
  expect(editor.report).not.toHaveBeenCalled();
  expect(editor.diagnostics.mock.lastCall![1]).toHaveLength(1);
  const session = servers.session(1)!;
  const textDocument = { uri: session.uri };
  const position = { line: 0, character: 0 };
  expect(await session.request("textDocument/hover", { textDocument, position })).toEqual({
    contents: "Done 1 of 2",
  });
  expect(await session.request("textDocument/documentSymbol", { textDocument })).toMatchObject([
    { name: "Release" },
    { name: "Later" },
  ]);
});
