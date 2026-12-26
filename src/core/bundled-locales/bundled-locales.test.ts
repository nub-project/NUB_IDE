import { expect, test } from "vitest";
import monacoIndices from "../../ui/monaco-messages.json";
import { loadExtensions, type Extension, type ExtensionFiles } from "../extensions";
import { loadSnippets } from "../highlight";
import { t, useTranslations } from "../i18n";
import en from "../i18n/en.json";
import { loadMessages } from "../i18n/packs";

const shipped = import.meta.glob<string>("/extensions/**/*", {
  query: "?raw",
  import: "default",
  eager: true,
});

const files: ExtensionFiles = {
  async listDir(folder) {
    const entries = new Map<string, boolean>();
    for (const path of Object.keys(shipped)) {
      if (!path.startsWith(`${folder}/`)) continue;
      const [name, ...rest] = path.slice(folder.length + 1).split("/");
      entries.set(name!, rest.length > 0);
    }
    return [...entries].map(([name, isDir]) => ({ name, isDir, path: `${folder}/${name}` }));
  },
  async resolveInside(folder, relative) {
    const path = `${folder}/${relative}`;
    if (!(path in shipped)) throw new Error(`${path} does not exist`);
    return path;
  },
  async readFile(path) {
    return shipped[path]!;
  },
};

const load = (locale: string) => loadExtensions(files, ["/extensions"], locale);

async function ukrainian() {
  const registry = await load("uk");
  return loadMessages(files, registry.contributions.localizations, "uk");
}

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

test("the Ukrainian catalogue has every English key with the same placeholders", async () => {
  const { messages, problems } = await ukrainian();
  expect(problems).toEqual([]);
  expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
  for (const [key, english] of Object.entries(en)) {
    expect(placeholders(messages[key]!), key).toEqual(placeholders(english));
  }
});

test("every %key% of a built-in extension is translated", () => {
  const manifests = Object.keys(shipped).filter((path) => path.endsWith("/extension.json"));
  for (const manifest of manifests) {
    const folder = manifest.slice(0, manifest.lastIndexOf("/"));
    const used = Object.entries(shipped)
      .filter(([path]) => path.startsWith(`${folder}/`) && !path.startsWith(`${folder}/l10n/`))
      .flatMap(([, text]) => [...text.matchAll(/"%([^%"]+)%"/g)].map((match) => match[1]!));
    for (const locale of ["en", "uk"]) {
      const l10n = JSON.parse(shipped[`${folder}/l10n/${locale}.json`] ?? "{}");
      expect(
        used.filter((key) => !(key in l10n)),
        `${folder} ${locale}`,
      ).toEqual([]);
    }
  }
});

test("manifest strings and snippets follow the locale", async () => {
  for (const [locale, pattern] of [
    ["en", /^[^%а-яіїєґ]+$/i],
    ["uk", /[а-яіїєґ]/i],
  ] as const) {
    const { contributions, problems } = await load(locale);
    expect(problems).toEqual([]);
    const snippets = [...(await loadSnippets(files, contributions.snippets)).values()].flat();
    expect(snippets).not.toHaveLength(0);
    const descriptions = [
      ...snippets.map(({ description }) => description),
      ...contributions.configuration.flatMap(({ properties }) =>
        Object.values(properties).map(({ description }) => description!),
      ),
    ];
    for (const text of descriptions) expect(text).toMatch(pattern);
  }
});

test("a key without a translation is shown in English", () => {
  useTranslations(() => ({ "command.save": "Zapisz" }));
  expect(t("command.save")).toBe("Zapisz");
  expect(t("command.saveAs")).toBe(en["command.saveAs"]);
  useTranslations(() => ({}));
});

test("a broken pack is reported and the others still load", async () => {
  const extension = { name: "a", folder: "/a" } as Extension;
  const pack = (path: string) => ({ extension, path, locale: "pl", name: "Polski" });
  const contents: Record<string, string> = { "/a/bad": "{", "/a/good": '{ "x": "y", "n": 1 }' };
  const { messages, problems } = await loadMessages(
    { readFile: async (path) => contents[path]! },
    [pack("/a/bad"), pack("/a/good"), { ...pack("/a/missing"), locale: "de" }],
    "pl",
  );
  expect(messages).toEqual({ x: "y" });
  expect(problems.map(({ file }) => file)).toEqual(["bad"]);
});

// The indices change when the editor library does, which would mislabel its menus.
test("the indices of the editor's own messages still name the same English text", () => {
  const sources = import.meta.glob<string>(
    "/node_modules/monaco-editor/esm/vs/{base,editor,platform}/**/*.js",
    { query: "?raw", import: "default", eager: true },
  );
  const found = new Map<number, string>();
  for (const source of Object.values(sources)) {
    const calls = source.matchAll(/localize2?\((\d+), ("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g);
    for (const [, index, literal] of calls) {
      const text = literal!.slice(1, -1).replace(/\\(["'])/g, "$1");
      found.set(Number(index), text.replaceAll("&&", ""));
    }
  }
  for (const [key, indices] of Object.entries(monacoIndices)) {
    for (const index of indices) {
      expect(found.get(index), `${key} ${index}`).toBe(en[key as keyof typeof en]);
    }
  }
});
