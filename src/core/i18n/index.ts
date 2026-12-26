import en from "./en.json";

export type MessageKey = keyof typeof en;

export function t(key: MessageKey, params: Record<string, string> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (placeholder, name) => params[name] ?? placeholder);
}
