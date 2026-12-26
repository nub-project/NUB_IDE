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
export { theme, type Theme } from "./theme";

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
  /** The name the highlighter knows the theme by. */
  themeName: string;
  theme: Theme;
  problems: FileProblem[];
}

// Monaco accepts only letters, digits and hyphens.
const themeName = "nub-theme";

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
    const file = path.slice(extension.folder.length + 1) || baseName(path);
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

  // The first theme that can be read is the default one.
  let chosen: Theme | undefined;
  for (const item of contributions.themes) {
    const type = item.uiTheme === "vs" || item.uiTheme === "hc-light" ? "light" : "dark";
    chosen = await use(item, item.path, (json) => theme(type, json));
    if (chosen) break;
  }
  chosen ??= theme("dark");

  const highlighter = await createHighlighterCore({
    themes: [
      {
        name: themeName,
        type: chosen.type,
        colors: chosen.colors,
        tokenColors: chosen.tokenColors,
      },
    ],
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
    language === undefined
      ? []
      : [{ id: language, aliases: undefined, extensions: undefined, filenames: undefined }],
  );
  const languages = mergeLanguages([...contributions.languages, ...named]);

  return {
    languages,
    configurations,
    snippets: bySnippetLanguage,
    highlighter,
    themeName,
    theme: chosen,
    problems,
  };
}
