import { loadExtensions, type Registry } from "../core/extensions";
import type { FileProblem } from "../core/highlight";
import { useTranslations, type Messages } from "../core/i18n";
import { loadMessages } from "../core/i18n/packs";
import { disabledExtensions, languageField, valueOf } from "../core/settings";
import { baseName } from "../core/explorer";
import { backend } from "./backend";
import { files } from "./extensions";
import monacoIndices from "./monaco-messages.json";
import { loadSettings, settings } from "./settings.svelte";

let messages = $state.raw<Messages>({});
useTranslations(() => messages);

export interface Localized {
  locale: string;
  registry: Registry;
  problems: FileProblem[];
}

/** Reads the extensions in `wanted`, or English if no pack offers it, and switches `t()` to it. */
export async function useLanguage(wanted: string): Promise<Localized> {
  const roots = await backend.extensionRoots();
  const disabled = new Set(disabledExtensions(settings.stored));
  let registry = await loadExtensions(files, roots, wanted, disabled);
  const field = languageField(registry.contributions.localizations);
  const locale = valueOf(field, { [field.key]: wanted }) as string;
  if (locale !== wanted) registry = await loadExtensions(files, roots, locale, disabled);
  const found = await loadMessages(files, registry.contributions.localizations, locale);
  messages = found.messages;
  document.documentElement.lang = locale;
  const problems = found.problems.map(({ extension, file, error }) => ({
    extension: baseName(extension.folder),
    file,
    error,
  }));
  return { locale, registry, problems };
}

// Monaco reads some of its strings while its modules load, so it keeps the language of the start.
function translateMonaco(locale: string): void {
  const table: string[] = [];
  for (const [key, indices] of Object.entries(monacoIndices)) {
    const text = messages[key];
    if (text !== undefined) for (const index of indices) table[index] = text;
  }
  Object.assign(globalThis, { _VSCODE_NLS_MESSAGES: table, _VSCODE_NLS_LANGUAGE: locale });
}

let started: Promise<Localized> | undefined;

/** Must settle before anything imports Monaco. */
export function startLanguage(): Promise<Localized> {
  return (started ??= (async () => {
    await loadSettings();
    const stored = settings.stored[languageField([]).key];
    const loaded = await useLanguage(typeof stored === "string" ? stored : "en");
    translateMonaco(loaded.locale);
    return loaded;
  })());
}
