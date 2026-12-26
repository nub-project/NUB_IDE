import { applyEdits, modify, parse, type ParseError } from "jsonc-parser";
import type { Contributions } from "../extensions";
import { isObject } from "../highlight/json";
import { fallbackLocale } from "../i18n/packs";

export type Value = string | number | boolean;

export interface Field {
  key: string;
  type: "string" | "boolean" | "number" | "integer";
  default: Value;
  options?: string[];
  /** What the options are called on screen; an option without one is shown as it is. */
  labels?: Record<string, string>;
  min?: number;
  max?: number;
  description?: string;
}

export const editorFields = [
  { key: "editor.fontSize", type: "integer", default: 13, min: 8, max: 40 },
  { key: "editor.tabSize", type: "integer", default: 4, min: 1, max: 16 },
  { key: "editor.wordWrap", type: "boolean", default: false },
  { key: "editor.minimap", type: "boolean", default: true },
] as const satisfies Field[];

/** In seconds; zero turns autosave off. */
export const autoSaveField = {
  key: "files.autoSaveInterval",
  type: "integer",
  default: 0,
  min: 0,
  max: 3600,
} as const satisfies Field;

/** The names of the extensions the user turned off. */
export const disabledKey = "extensions.disabled";

export function disabledExtensions(stored: Record<string, unknown>): string[] {
  const value = stored[disabledKey];
  return Array.isArray(value) ? value.filter((name) => typeof name === "string") : [];
}

/** The first theme is the default one. */
export function themeField(themes: { id: string; label: string }[]) {
  return {
    key: "workbench.colorTheme",
    type: "string",
    default: themes[0]?.id ?? "",
    options: themes.map(({ id }) => id),
    labels: Object.fromEntries(themes.map(({ id, label }) => [id, label])),
  } satisfies Field;
}

/** English and every locale a language pack offers, named as the pack names it. */
export function languageField(packs: { locale: string; name: string }[]) {
  const labels = new Map([[fallbackLocale, "English"]]);
  for (const { locale, name } of packs) if (!labels.has(locale)) labels.set(locale, name);
  return {
    key: "workbench.language",
    type: "string",
    default: fallbackLocale,
    options: [...labels.keys()],
    labels: Object.fromEntries(labels),
  } satisfies Field;
}

export interface Section {
  title: string;
  fields: Field[];
}

function fits({ type, options, min = -Infinity, max = Infinity }: Field, value: unknown): boolean {
  if (type === "boolean") return typeof value === "boolean";
  if (type === "string") {
    return typeof value === "string" && (!options || options.includes(value));
  }
  if (type === "integer" && !Number.isInteger(value)) return false;
  return typeof value === "number" && value >= min && value <= max;
}

/** The stored value, or the default when there is none or it does not suit the field. */
export function valueOf(field: Field, stored: Record<string, unknown>): Value {
  const value = stored[field.key];
  return fits(field, value) ? (value as Value) : field.default;
}

/** One section per extension; a key that is already taken is left out. */
export function extensionSections(configurations: Contributions["configuration"]): Section[] {
  const taken = new Set<string>([
    themeField([]).key,
    languageField([]).key,
    autoSaveField.key,
    disabledKey,
    ...editorFields.map((field) => field.key),
  ]);
  return (configurations ?? []).flatMap(({ title, properties, extension }) => {
    const fields: Field[] = [];
    for (const [key, property] of Object.entries(properties)) {
      if (taken.has(key)) continue;
      taken.add(key);
      const { type, description } = property;
      const options = type === "string" ? property.enum : undefined;
      const empty = type === "string" ? (options?.[0] ?? "") : type === "boolean" ? false : 0;
      const field: Field = { key, type, default: empty, options, description };
      if (fits(field, property.default)) field.default = property.default as Value;
      fields.push(field);
    }
    if (!fields.length) return [];
    return [{ title: title ?? extension.displayName ?? extension.name, fields }];
  });
}

export interface SettingsFile {
  /** Resolves to `undefined` when there is no file yet. */
  read(): Promise<string | undefined>;
  write(text: string): Promise<void>;
}

export class DamagedSettings extends Error {}

export function createSettings(file: SettingsFile) {
  async function load() {
    const text = (await file.read())?.replace(/^\uFEFF/, "").trim() || "{}";
    const errors: ParseError[] = [];
    const values: unknown = parse(text, errors, { allowTrailingComma: true });
    if (errors.length || !isObject(values)) throw new DamagedSettings();
    return { text, values };
  }

  let writing: Promise<unknown> = Promise.resolve();

  return {
    read: async () => (await load()).values,
    /** Resolves once every change made so far is on disk or has failed. */
    flush: async () => void (await writing),
    /**
     * Changes one key of the file as it is now, keeping comments and unknown keys. Rejects and
     * writes nothing when the file cannot be understood.
     */
    set(key: string, value: Value | string[]): Promise<Record<string, unknown>> {
      const next = writing.then(async () => {
        const { text, values } = await load();
        const edits = modify(text, [key], value, {
          formattingOptions: { insertSpaces: true, tabSize: 2, eol: "\n" },
        });
        await file.write(applyEdits(text, edits) + "\n");
        return { ...values, [key]: value };
      });
      // A failed change must not fail the ones queued after it.
      writing = next.catch(() => undefined);
      return next;
    },
  };
}
