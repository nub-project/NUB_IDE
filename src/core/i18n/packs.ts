import type { Contributions, Extension } from "../extensions";
import { parseObject } from "../highlight/json";
import { baseName } from "../explorer";
import type { Messages } from "./index";

/** Built in, so no pack has to contribute it. */
export const fallbackLocale = "en";

export interface PackProblem {
  extension: Extension;
  file: string;
  error: unknown;
}

/** The strings of every pack for `locale`; of two translations of a key the first wins. */
export async function loadMessages(
  files: { readFile(path: string): Promise<string> },
  packs: Contributions["localizations"],
  locale: string,
): Promise<{ messages: Messages; problems: PackProblem[] }> {
  let messages: Messages = {};
  const problems: PackProblem[] = [];
  for (const { extension, path, locale: offered } of packs) {
    if (offered !== locale) continue;
    const file = baseName(path);
    try {
      const json = parseObject(await files.readFile(path), file);
      const strings = Object.entries(json).filter(([, value]) => typeof value === "string");
      messages = { ...(Object.fromEntries(strings) as Messages), ...messages };
    } catch (error) {
      problems.push({ extension, file, error });
    }
  }
  return { messages, problems };
}
