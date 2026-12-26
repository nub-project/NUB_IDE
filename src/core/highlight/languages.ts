import { baseName } from "../explorer";
import type { Contributions } from "../extensions";

export interface Language {
  id: string;
  name: string;
  extensions: string[];
  filenames: string[];
}

export const plainText = "plaintext";

/** Several extensions may contribute to one language. */
export function mergeLanguages(
  contributed: Pick<
    Contributions["languages"][number],
    "id" | "aliases" | "extensions" | "filenames"
  >[],
): Language[] {
  const merged = new Map<string, Language>();
  for (const { id, aliases, extensions = [], filenames = [] } of contributed) {
    const known = merged.get(id) ?? { id, name: id, extensions: [], filenames: [] };
    if (known.name === id) known.name = aliases?.[0] ?? id;
    known.extensions.push(...extensions);
    known.filenames.push(...filenames);
    merged.set(id, known);
  }
  return [...merged.values()];
}

/** A whole file name wins over an extension, and a longer extension over a shorter one. */
export function languageFor(path: string | undefined, languages: Language[]): string {
  if (path === undefined) return plainText;
  const name = baseName(path).toLowerCase();
  const named = languages.find((language) =>
    language.filenames.some((filename) => filename.toLowerCase() === name),
  );
  if (named) return named.id;
  let found = { id: plainText, length: 0 };
  for (const { id, extensions } of languages) {
    for (const extension of extensions) {
      if (extension.length > found.length && name.endsWith(extension.toLowerCase())) {
        found = { id, length: extension.length };
      }
    }
  }
  return found.id;
}
