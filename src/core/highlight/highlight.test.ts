import { expect, test } from "vitest";
import { loadExtensions } from "../extensions";
import { languageConfiguration } from "./configuration";
import { loadHighlighting } from "./index";
import { languageFor, mergeLanguages } from "./languages";
import { snippets } from "./snippets";
import { contrast, theme } from "./theme";

test("a file name wins over an extension and a longer extension over a shorter one", () => {
  const languages = mergeLanguages([
    { id: "short", extensions: [".q"] },
    { id: "long", extensions: [".test.q"] },
    { id: "named", filenames: ["Toyfile"] },
    { id: "short", aliases: ["Short"], extensions: [".qq"] },
  ]);
  expect(languageFor("C:\\a\\b.Q", languages)).toBe("short");
  expect(languageFor("/a/b.test.q", languages)).toBe("long");
  expect(languageFor("/a/toyfile", languages)).toBe("named");
  expect(languageFor("/a/b.qq", languages)).toBe("short");
  expect(languageFor("/a/b.txt", languages)).toBe("plaintext");
  expect(languageFor(undefined, languages)).toBe("plaintext");
  expect(languages[0]!.name).toBe("Short");
});

test("a language configuration gets expressions, pair objects and indent actions", () => {
  const found = languageConfiguration({
    comments: { lineComment: "#" },
    autoClosingPairs: [["(", ")"], { open: '"', close: '"', notIn: ["string"] }],
    indentationRules: { increaseIndentPattern: ":$", decreaseIndentPattern: { pattern: "^x" } },
    onEnterRules: [{ beforeText: "\\{$", action: { indent: "indent" } }],
    folding: { offSide: true },
  });
  expect(found).toMatchObject({
    comments: { lineComment: "#" },
    autoClosingPairs: [{ open: "(", close: ")" }, { open: '"' }],
    indentationRules: { increaseIndentPattern: /:$/, decreaseIndentPattern: /^x/ },
    onEnterRules: [{ beforeText: /\{$/, action: { indentAction: 1 } }],
    folding: { offSide: true },
  });
  expect(found).not.toHaveProperty("wordPattern");
  expect(() => languageConfiguration({ wordPattern: "(" })).toThrow();
  expect(() => languageConfiguration({ brackets: ["("] })).toThrow();
});

test("a snippet may have several prefixes and a body of several lines", () => {
  expect(
    snippets({
      Loop: { prefix: ["for", "loop"], body: ["for $1 {", "}"] },
      Empty: { prefix: "no" },
    }),
  ).toEqual([
    { prefix: "for", body: "for $1 {\n}", description: "Loop" },
    { prefix: "loop", body: "for $1 {\n}", description: "Loop" },
  ]);
});

test("colours a theme leaves out are filled so that they can be read", () => {
  for (const type of ["dark", "light"] as const) {
    const { colors } = theme(type);
    expect(contrast(colors.foreground!, colors["editor.background"]!)).toBeGreaterThan(4.5);
    expect(contrast(colors.descriptionForeground!, colors["sideBar.background"]!)).toBeGreaterThan(
      4.5,
    );
  }
  const own = theme("dark", {
    colors: { "editor.background": "#000000", "activityBar.foreground": "#ffffff", x: "red" },
    tokenColors: [{ scope: "string, comment", settings: { foreground: "#fff" } }],
  });
  expect(own.colors["editor.background"]).toBe("#000000");
  expect(own.colors).not.toHaveProperty("x");
  expect(
    contrast(own.colors["activityBar.foreground"]!, own.colors["activityBar.activeBackground"]!),
  ).toBeGreaterThan(3);
  expect(own.tokenColors[0]!.scope).toEqual(["string", "comment"]);
});

const disk: Record<string, string> = {
  "/ext/toy/extension.json": JSON.stringify({
    name: "toy",
    version: "1.0.0",
    contributes: {
      languages: [{ id: "toy", extensions: [".toy"], configuration: "language.json" }],
      grammars: [
        { language: "toy", scopeName: "source.toy", path: "grammar.json" },
        { scopeName: "source.broken", path: "broken.json" },
      ],
      snippets: [{ language: "toy", path: "snippets.json" }],
      themes: [{ label: "Toy Theme", uiTheme: "vs-dark", path: "theme.json" }],
    },
  }),
  "/ext/toy/language.json": '{ // comment\n "comments": { "lineComment": "#" }, }',
  "/ext/toy/grammar.json": JSON.stringify({
    name: "Some Display Name",
    scopeName: "source.toy",
    patterns: [{ name: "keyword.toy", match: "\\bякщо\\b" }],
  }),
  "/ext/toy/broken.json": "{",
  "/ext/toy/snippets.json": '{ "Say": { "prefix": "say", "body": "say $1" } }',
  "/ext/toy/theme.json": JSON.stringify({
    tokenColors: [{ scope: "keyword", settings: { foreground: "#ff0000" } }],
  }),
};

const files = {
  async listDir(path: string) {
    const names = new Map<string, boolean>();
    for (const file of Object.keys(disk)) {
      if (!file.startsWith(`${path}/`)) continue;
      const [name, ...rest] = file.slice(path.length + 1).split("/");
      names.set(name!, rest.length > 0);
    }
    return [...names].map(([name, isDir]) => ({ name, path: `${path}/${name}`, isDir }));
  },
  resolveInside: async (folder: string, relative: string) => `${folder}/${relative}`,
  readFile: async (path: string) => disk[path]!,
};

test("an extension's grammar is coloured by its theme and a broken file is reported", async () => {
  const registry = await loadExtensions(files, ["/ext"], "en");
  const found = await loadHighlighting(files, registry.contributions);
  const { tokens } = found.highlighter.codeToTokens("якщо x", {
    lang: "toy",
    theme: found.themes[0]!.name,
  });
  expect(tokens[0]![0]).toMatchObject({ content: "якщо", color: "#FF0000" });
  expect(found.configurations.get("toy")).toEqual({ comments: { lineComment: "#" } });
  expect(found.snippets.get("toy")).toHaveLength(1);
  expect(found.problems.map(({ extension, file }) => [extension, file])).toEqual([
    ["toy", "broken.json"],
  ]);
});
