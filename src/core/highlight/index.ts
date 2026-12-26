import {
  createHighlighterCore,
  type HighlighterCore,
  type LanguageRegistration,
} from "@shikijs/core";
import { createOnigurumaEngine } from "@shikijs/engine-oniguruma";
import { baseName } from "../explorer";
import type { Contributions, Extension } from "../extensions";
import { fail } from "../extensions/manifest";
import { languageConfiguration } from "./configuration";
import { isObject, parseObject } from "./json";
import { mergeLanguages, type Language } from "./languages";
import { snippets, type Snippet } from "./snippets";
import { theme, type Theme } from "./theme";

export { languageFor, plainText, type Language } from "./languages";
export type { Snippet } from "./snippets";
export { theme, type Theme, type ThemeType } from "./theme";

export interface FileProblem {
  extension: string;
  file: string;
  error: unknown;
}

export interface Highlighting {
  languages: Language[];
  configurations: Map<string, Record<string, unknown>>;
  snippets: Map<string, Snippet[]>;
  highlighter: HighlighterCore;
  themes: LoadedTheme[];
  problems: FileProblem[];
}

export interface LoadedTheme {
  /** What the settings store. */
  id: string;
  label: string;
  /** What the highlighter knows the theme by; Monaco accepts only letters, digits and hyphens. */
  name: string;
  theme: Theme;
}

/** Loads what the extensions contribute to the editor; a broken file is reported and skipped. */
export async function loadHighlighting(
  files: { readFile(path: string): Promise<string> },
  contributions: Contributions,
): Promise<Highlighting> {
  const problems: FileProblem[] = [];

  async function use<T>(
    { extension }: { extension: Extension },
    path: string,
    read: (json: Record<string, unknown>) => T | Promise<T>,
  ): Promise<T | undefined> {
    const file = baseName(path);
    try {
      return await read(parseObject(await files.readFile(path), file));
    } catch (error) {
      problems.push({ extension: baseName(extension.folder), file, error });
      return undefined;
    }
  }

  const configurations = new Map<string, Record<string, unknown>>();
  for (const language of contributions.languages) {
    if (language.configuration === undefined) continue;
    const found = await use(language, language.configuration, languageConfiguration);
    if (found) configurations.set(language.id, found);
  }

  const bySnippetLanguage = new Map<string, Snippet[]>();
  for (const item of contributions.snippets) {
    const found = (await use(item, item.path, snippets)) ?? [];
    bySnippetLanguage.set(item.language, [
      ...(bySnippetLanguage.get(item.language) ?? []),
      ...found,
    ]);
  }

  const themes: LoadedTheme[] = [];
  for (const item of contributions.themes) {
    const id = item.id ?? item.label;
    if (themes.some((loaded) => loaded.id === id)) continue;
    const type = item.uiTheme === "vs" || item.uiTheme === "hc-light" ? "light" : "dark";
    const found = await use(item, item.path, (json) => theme(type, json));
    if (found) {
      themes.push({ id, label: item.label, name: `theme-${themes.length}`, theme: found });
    }
  }

  // All at once: `shikiToMonaco` defines only the themes the highlighter holds when it is called.
  const registered = themes.length ? themes : [{ name: "theme-0", theme: theme("dark") }];
  const highlighter = await createHighlighterCore({
    themes: registered.map(({ name, theme: { type, colors, tokenColors } }) => ({
      name,
      type,
      colors,
      tokenColors,
    })),
    langs: [],
    engine: createOnigurumaEngine(import("@shikijs/engine-oniguruma/wasm-inlined")),
  });
  for (const grammar of contributions.grammars) {
    await use(grammar, grammar.path, async (json) => {
      if (!Array.isArray(json.patterns) && !isObject(json.repository)) {
        fail("extension.invalidGrammar", {});
      }
      // The highlighter finds a grammar by `name`, whatever the file calls itself.
      await highlighter.loadLanguage({
        ...json,
        name: grammar.language ?? grammar.scopeName,
        scopeName: grammar.scopeName,
        injectTo: grammar.injectTo,
      } as unknown as LanguageRegistration);
    });
  }

  // A language that only a grammar or a snippet file names still needs to exist.
  const named = [...contributions.grammars, ...contributions.snippets].flatMap(({ language }) =>
    language === undefined ? [] : [{ id: language }],
  );
  const languages = mergeLanguages([...contributions.languages, ...named]);

  return {
    languages,
    configurations,
    snippets: bySnippetLanguage,
    highlighter,
    themes,
    problems,
  };
}
