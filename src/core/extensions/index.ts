import { baseName, type Entry } from "../explorer";
import { checkManifest, fail, localize, type Contributes, type Manifest } from "./manifest";

export { ManifestError } from "./manifest";

export interface ExtensionFiles {
  listDir(path: string): Promise<Entry[]>;
  /** The full path of an existing file inside `folder`; rejects if it leads elsewhere. */
  resolveInside(folder: string, relative: string): Promise<string>;
  readFile(path: string): Promise<string>;
}

export type Extension = Manifest & {
  folder: string;
  /** The one of the roots it was found under. */
  root: string;
  /** A disabled extension is listed and contributes nothing. */
  enabled: boolean;
  /** Its `l10n` strings in the loaded locale, for the files that use `%key%`. */
  messages: Record<string, string>;
};

type Item<K extends keyof Contributes> =
  NonNullable<Contributes[K]> extends (infer T)[] ? T : NonNullable<Contributes[K]>;

/** Every path in a contribution is a full path to an existing file. */
export type Contributions = {
  [K in keyof Contributes]: (Item<K> & { extension: Extension })[];
};

export interface Problem {
  folder: string;
  path: string;
  root: string;
  // A `ManifestError`, or whatever `ExtensionFiles` rejected with.
  error: unknown;
}

export interface Registry {
  extensions: Extension[];
  contributions: Contributions;
  problems: Problem[];
}

const MANIFEST = "extension.json";

async function readJson(files: ExtensionFiles, folder: string, relative: string): Promise<unknown> {
  const contents = await files.readFile(await files.resolveInside(folder, relative));
  try {
    return JSON.parse(contents.replace(/^\uFEFF/, ""));
  } catch {
    return fail("extension.invalidJson", { file: relative });
  }
}

async function readMessages(
  files: ExtensionFiles,
  folder: string,
  entries: Entry[],
  locale: string,
): Promise<Record<string, string>> {
  const l10n = entries.find((entry) => entry.isDir && entry.name === "l10n");
  if (!l10n) return {};
  const available = new Set((await files.listDir(l10n.path)).map((entry) => entry.name));
  const messages: Record<string, string> = {};
  // English first, so that it fills what the locale lacks.
  for (const name of new Set(["en.json", `${locale}.json`])) {
    if (!available.has(name)) continue;
    const json = await readJson(files, folder, `l10n/${name}`);
    for (const [key, value] of Object.entries(Object(json))) {
      if (typeof value === "string") messages[key] = value;
    }
  }
  return messages;
}

async function loadManifest(
  files: ExtensionFiles,
  folder: string,
  messages: Record<string, string>,
): Promise<Manifest> {
  const json = localize(await readJson(files, folder, MANIFEST), messages);
  const named = new Set<string>();
  checkManifest(json, (relative) => (named.add(relative), relative));
  const resolved = new Map(
    await Promise.all(
      [...named].map(async (path) => [path, await files.resolveInside(folder, path)] as const),
    ),
  );
  return checkManifest(json, (relative) => resolved.get(relative)!);
}

function emptyContributions(): Contributions {
  return {
    languages: [],
    grammars: [],
    snippets: [],
    themes: [],
    configuration: [],
    commands: [],
    keybindings: [],
    languageServers: [],
    runners: [],
    localizations: [],
  };
}

function register(
  registry: Registry,
  manifest: Manifest,
  location: Pick<Extension, "folder" | "root" | "messages">,
  disabled: ReadonlySet<string>,
): void {
  if (registry.extensions.some((known) => known.name === manifest.name)) {
    fail("extension.duplicate", { name: manifest.name });
  }
  const extension = { ...manifest, ...location, enabled: !disabled.has(manifest.name) };
  registry.extensions.push(extension);
  if (!extension.enabled) return;
  for (const [kind, contributed] of Object.entries(manifest.contributes ?? {})) {
    const target: object[] = registry.contributions[kind as keyof Contributions];
    for (const item of [contributed ?? []].flat()) target.push({ ...item, extension });
  }
}

/**
 * Loads every folder with an `extension.json` under `roots`; a broken one becomes a problem and
 * contributes nothing, as do the `disabled` names. Of two extensions with one name the first wins.
 */
export async function loadExtensions(
  files: ExtensionFiles,
  roots: string[],
  locale: string,
  disabled: ReadonlySet<string> = new Set(),
): Promise<Registry> {
  const registry: Registry = {
    extensions: [],
    contributions: emptyContributions(),
    problems: [],
  };
  const report = (path: string, root: string) => (error: unknown) => {
    registry.problems.push({ folder: baseName(path), path, root, error });
  };
  for (const root of roots) {
    const folders = await files.listDir(root).catch((error) => {
      report(root, root)(error);
      return [];
    });
    for (const { path: folder, isDir } of folders) {
      if (!isDir) continue;
      try {
        const entries = await files.listDir(folder);
        if (!entries.some((entry) => !entry.isDir && entry.name === MANIFEST)) continue;
        const messages = await readMessages(files, folder, entries, locale);
        const manifest = await loadManifest(files, folder, messages);
        register(registry, manifest, { folder, root, messages }, disabled);
      } catch (error) {
        report(folder, root)(error);
      }
    }
  }
  return registry;
}
