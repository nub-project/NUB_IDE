import en from "./en.json";

export type MessageKey = keyof typeof en;
export type Messages = Record<string, string>;

const none: Messages = {};
let translations = () => none;

/** English stands in for every key that `source` lacks. */
export function useTranslations(source: () => Messages): void {
  translations = source;
}

export function t(key: MessageKey, params: Record<string, string> = {}): string {
  const text = translations()[key] ?? en[key];
  return text.replace(/\{(\w+)\}/g, (placeholder, name) => params[name] ?? placeholder);
}
