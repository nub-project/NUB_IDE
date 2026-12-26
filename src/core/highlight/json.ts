import { parse, type ParseError } from "jsonc-parser";
import { fail } from "../extensions/manifest";

/** VS Code files may carry comments and trailing commas. */
export function parseObject(text: string, file: string): Record<string, unknown> {
  const errors: ParseError[] = [];
  const value: unknown = parse(text.replace(/^\uFEFF/, ""), errors, { allowTrailingComma: true });
  if (errors.length || !isObject(value)) return fail("extension.invalidJson", { file });
  return value;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
