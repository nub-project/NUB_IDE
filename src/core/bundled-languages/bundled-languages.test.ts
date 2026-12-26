import { expect, test } from "vitest";
import { loadExtensions, type ExtensionFiles } from "../extensions";
import { loadHighlighting } from "../highlight";

// The languages are not spelled out: this file is part of the sources it scans.
const shipped = import.meta.glob<string>("/extensions/**/*", {
  query: "?raw",
  import: "default",
  eager: true,
});
const sources = import.meta.glob<string>(["/src/**/*", "/src-tauri/src/**/*"], {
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

const load = () => loadExtensions(files, ["/extensions"], "en");

test("the built-in language extensions load whole", async () => {
  const registry = await load();
  const highlighting = await loadHighlighting(files, registry.contributions);
  expect(registry.problems).toEqual([]);
  expect(highlighting.problems).toEqual([]);

  const { languages, grammars, snippets, languageServers, runners, configuration } =
    registry.contributions;
  expect(languageServers).toHaveLength(3);
  for (const server of languageServers) {
    const own = <T extends { extension: unknown }>(items: T[]) =>
      items.filter(({ extension }) => extension === server.extension);
    const [language] = own(languages);
    expect(language?.icon).toBeDefined();
    expect(language?.configuration).toBeDefined();
    expect(own(grammars)).toMatchObject([{ language: language!.id }]);
    expect(own(snippets)).toMatchObject([{ language: language!.id }]);
    expect(server).toMatchObject({ language: language!.id, args: ["lsp"] });
    expect(server.minVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(own(runners)).toMatchObject([
      {
        language: language!.id,
        command: server.command,
        args: ["${file}"],
        pathSetting: server.pathSetting,
      },
    ]);
    expect(Object.keys(own(configuration)[0]!.properties)).toEqual([server.pathSetting]);
    expect(highlighting.highlighter.getLoadedLanguages()).toContain(language!.id);
  }
});

test("the sources name no language of the built-in extensions", async () => {
  const { contributions } = await load();
  const names = contributions.languageServers.map(({ command }) => command.toLowerCase());
  expect(names).toHaveLength(3);
  const paths = Object.keys(sources);
  expect(paths.some((path) => path.startsWith("/src/"))).toBe(true);
  expect(paths.some((path) => path.endsWith(".rs"))).toBe(true);
  const found = paths.flatMap((path) => {
    const text = `${path}\n${sources[path]}`.toLowerCase();
    expect(sources[path], path).not.toBe("");
    return names.filter((name) => text.includes(name)).map((name) => `${path}: ${name}`);
  });
  expect(found).toEqual([]);
});
