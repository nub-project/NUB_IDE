import { describe, expect, test } from "vitest";
import { loadExtensions, ManifestError, type ExtensionFiles } from "./index";

function fileSystem(contents: Record<string, unknown>): ExtensionFiles {
  const paths = Object.keys(contents);
  return {
    async listDir(dir) {
      const names = new Map<string, boolean>();
      for (const path of paths) {
        if (!path.startsWith(`${dir}/`)) continue;
        const [name, ...rest] = path.slice(dir.length + 1).split("/");
        names.set(name!, rest.length > 0);
      }
      if (!names.size) throw new Error(`no folder: ${dir}`);
      return [...names].sort().map(([name, isDir]) => ({ name, path: `${dir}/${name}`, isDir }));
    },
    async resolveInside(folder, relative) {
      const path = `${folder}/${relative}`;
      if (!paths.includes(path)) throw new Error(`no file: ${path}`);
      return path;
    },
    async readFile(path) {
      const value = contents[path];
      return typeof value === "string" ? value : JSON.stringify(value);
    },
  };
}

const manifest = (contributes: object = {}, rest: object = {}) => ({
  name: "sample",
  version: "1.0.0",
  contributes,
  ...rest,
});

async function load(contents: Record<string, unknown>, locale = "en") {
  return loadExtensions(fileSystem(contents), ["root"], locale);
}

async function problem(contents: Record<string, unknown>) {
  const { extensions, problems } = await load(contents);
  expect(extensions).toEqual([]);
  expect(problems).toHaveLength(1);
  expect(problems[0]!.folder).toBe("a");
  return (problems[0]!.error as Error).message;
}

describe("a valid extension", () => {
  const contents = {
    "root/a/extension.json": manifest(
      {
        languages: [
          {
            id: "toy",
            extensions: [".toy"],
            configuration: "./language.json",
            icon: { light: "icons/toy.png", dark: "icons\\toy.png" },
          },
        ],
        grammars: [{ language: "toy", scopeName: "source.toy", path: "syntaxes/../toy.json" }],
        snippets: [{ language: "toy", path: "snippets.json" }],
        themes: [{ label: "Toy Dark", uiTheme: "vs-dark", path: "theme.json" }],
        configuration: { title: "Toy", properties: { "toy.path": { type: "string" } } },
        commands: [{ command: "toy.hello", title: "Hello" }],
        keybindings: [{ command: "toy.hello", key: "ctrl+h" }],
        languageServers: [{ language: "toy", command: "toy", args: ["lsp"] }],
        runners: [{ language: "toy", command: "toy", args: ["${file}"] }],
        localizations: [{ locale: "xx", name: "Toyish", path: "theme.json" }],
        somethingNewer: [{}],
      },
      { main: "main.js" },
    ),
    "root/a/language.json": {},
    "root/a/icons/toy.png": "",
    "root/a/toy.json": {},
    "root/a/snippets.json": {},
    "root/a/theme.json": {},
    "root/a/main.js": "",
  };

  test("registers every contribution with full paths", async () => {
    const { extensions, contributions, problems } = await load(contents);
    expect(problems).toEqual([]);
    expect(extensions).toMatchObject([{ name: "sample", folder: "root/a", main: "root/a/main.js" }]);
    expect(contributions.languages[0]).toMatchObject({
      id: "toy",
      configuration: "root/a/language.json",
      icon: { light: "root/a/icons/toy.png", dark: "root/a/icons/toy.png" },
      extension: extensions[0],
    });
    expect(contributions.grammars[0]!.path).toBe("root/a/toy.json");
    expect(contributions.configuration[0]!.properties["toy.path"]!.type).toBe("string");
    for (const items of Object.values(contributions)) expect(items).toHaveLength(1);
  });

  test("may start with a byte order mark", async () => {
    const json = `\uFEFF${JSON.stringify(manifest())}`;
    expect((await load({ "root/a/extension.json": json })).extensions).toHaveLength(1);
  });
});

test("a disabled extension is listed and contributes nothing", async () => {
  const theme = { label: "T", uiTheme: "vs", path: "t.json" };
  const files = fileSystem({
    "root/a/extension.json": manifest({ themes: [theme] }),
    "root/a/t.json": {},
  });
  const { extensions, contributions } = await loadExtensions(
    files,
    ["root"],
    "en",
    new Set(["sample"]),
  );
  expect(extensions).toMatchObject([{ name: "sample", enabled: false, root: "root" }]);
  expect(extensions[0]!.contributes?.themes).toHaveLength(1);
  expect(contributions.themes).toEqual([]);
});

test("a translation cannot change the program that runs", async () => {
  const { contributions } = await load({
    "root/a/extension.json": manifest({
      runners: [{ language: "toy", command: "%run%", args: ["%run%"] }],
    }),
    "root/a/l10n/en.json": { run: "other" },
  });
  expect(contributions.runners[0]).toMatchObject({ command: "%run%", args: ["%run%"] });
});

test("a folder without a manifest is not an extension", async () => {
  const registry = await load({ "root/a/readme.md": "", "root/file.txt": "" });
  expect(registry).toMatchObject({ extensions: [], problems: [] });
});

test("translates %key% strings, falling back to English and then to the key", async () => {
  const contents = {
    "root/a/extension.json": manifest(
      {
        commands: [
          { command: "a", title: "%hello%" },
          { command: "b", title: "%bye%" },
          { command: "c", title: "%unknown%" },
        ],
      },
      { displayName: "%hello%" },
    ),
    "root/a/l10n/en.json": { hello: "Hello", bye: "Bye" },
    "root/a/l10n/uk.json": { hello: "Привіт" },
  };
  const { extensions, contributions } = await load(contents, "uk");
  expect(extensions[0]!.displayName).toBe("Привіт");
  expect(contributions.commands.map((c) => c.title)).toEqual(["Привіт", "Bye", "%unknown%"]);
});

describe("a broken extension", () => {
  test.each([
    ["not JSON", "{", "extension.json"],
    ["not an object", "[]", "extension.json"],
    ["without a name", { version: "1" }, "name"],
    ["with a name that is a path", manifest({}, { name: "../a" }), "name"],
    ["with a list that is not one", manifest({ themes: {} }), "contributes.themes"],
    [
      "with a field of the wrong type",
      manifest({ languages: [{ id: 1 }] }),
      "contributes.languages[0].id",
    ],
    [
      "with a program given as a path",
      manifest({ runners: [{ language: "toy", command: "./toy" }] }),
      "contributes.runners[0].command",
    ],
    [
      "with a bad version pattern",
      manifest({ languageServers: [{ language: "toy", command: "toy", versionPattern: "(" }] }),
      "versionPattern",
    ],
  ])("%s is reported and skipped", async (_, json, mentioned) => {
    expect(await problem({ "root/a/extension.json": json })).toContain(mentioned);
  });

  test("names a file that does not exist", async () => {
    const json = manifest({ snippets: [{ language: "toy", path: "no.json" }] });
    expect(await problem({ "root/a/extension.json": json })).toContain("no.json");
  });

  test("has a damaged translation", async () => {
    const contents = { "root/a/extension.json": manifest(), "root/a/l10n/en.json": "{" };
    expect(await problem(contents)).toContain("l10n/en.json");
  });

  test("does not stop the others or contribute anything", async () => {
    const theme = { label: "T", uiTheme: "vs", path: "t.json" };
    const { extensions, contributions, problems } = await load({
      "root/a/extension.json": manifest({ themes: [theme], grammars: [{}] }),
      "root/a/t.json": {},
      "root/b/extension.json": manifest({}, { name: "other" }),
    });
    expect(extensions.map((e) => e.name)).toEqual(["other"]);
    expect(contributions.themes).toEqual([]);
    expect(problems).toHaveLength(1);
  });

  test("repeats the name of an earlier one", async () => {
    const { extensions, problems } = await loadExtensions(
      fileSystem({
        "built-in/a/extension.json": manifest(),
        "user/b/extension.json": manifest(),
      }),
      ["built-in", "user"],
      "en",
    );
    expect(extensions.map((e) => e.folder)).toEqual(["built-in/a"]);
    expect(problems[0]!.error).toBeInstanceOf(ManifestError);
  });

  test("root that cannot be listed does not hide the other one", async () => {
    const { extensions, problems } = await loadExtensions(
      fileSystem({ "user/a/extension.json": manifest() }),
      ["missing", "user"],
      "en",
    );
    expect(extensions).toHaveLength(1);
    expect(problems.map((p) => p.folder)).toEqual(["missing"]);
  });
});

describe("a path that leaves the extension folder", () => {
  const outside = ["../x.json", "a/../../x.json", "..\\x.json", "/x.json", "C:\\x.json", "C:x"];
  const fields: [string, (path: string) => object][] = [
    ["main", (path) => manifest({}, { main: path })],
    ["icon", (path) => manifest({}, { icon: path })],
    ["language configuration", (path) => manifest({ languages: [{ id: "a", configuration: path }] })],
    [
      "language icon",
      (path) => manifest({ languages: [{ id: "a", icon: { light: path, dark: path } }] }),
    ],
    ["grammar", (path) => manifest({ grammars: [{ scopeName: "a", path }] })],
    ["snippets", (path) => manifest({ snippets: [{ language: "a", path }] })],
    ["theme", (path) => manifest({ themes: [{ label: "a", uiTheme: "vs", path }] })],
    ["localization", (path) => manifest({ localizations: [{ locale: "a", name: "a", path }] })],
  ];

  test.each(fields)("is refused in %s", async (_, build) => {
    for (const path of outside) {
      const message = await problem({ "root/a/extension.json": build(path), "root/x.json": {} });
      expect(message, path).toContain("outside");
    }
  });

  test("is refused when it comes from a translation", async () => {
    const contents = {
      "root/a/extension.json": manifest({}, { main: "%main%" }),
      "root/a/l10n/en.json": { main: "../x.js" },
    };
    expect(await problem(contents)).toContain("outside");
  });
});
