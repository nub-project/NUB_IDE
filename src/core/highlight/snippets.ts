export interface Snippet {
  prefix: string;
  body: string;
  description: string;
}

const lines = (value: unknown): string[] =>
  [value].flat().filter((item): item is string => typeof item === "string");

/** A VS Code snippet file: `name → { prefix, body, description }`. */
export function snippets(json: Record<string, unknown>): Snippet[] {
  return Object.entries(json).flatMap(([name, value]) => {
    const { prefix, body, description } = Object(value);
    const text = lines(body).join("\n");
    if (!text) return [];
    const detail = lines(description).join(" ") || name;
    return lines(prefix).map((item) => ({ prefix: item, body: text, description: detail }));
  });
}
