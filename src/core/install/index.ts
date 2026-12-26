import { unzipSync } from "fflate";
import type { Entry } from "../explorer";
import { loadExtensions, type Extension, type ExtensionFiles } from "../extensions";
import { fail } from "../extensions/manifest";

export interface PackageFile {
  /** Relative to the extension folder, with `/` separators. */
  path: string;
  bytes: Uint8Array;
}

export interface FolderFiles {
  listDir(path: string): Promise<Entry[]>;
  resolveInside(folder: string, relative: string): Promise<string>;
  readBytes(path: string): Promise<ArrayBuffer>;
}

/** Writes into a folder apart from the installed ones, which `commit` moves among them. */
export interface InstallHost {
  clear(): Promise<void>;
  stage(path: string, bytes: Uint8Array): Promise<void>;
  commit(name: string): Promise<void>;
}

const MANIFEST = "extension.json";
const MAX_ENTRIES = 2000;
const MAX_BYTES = 50 * 1024 * 1024;

// Windows reads these as devices, streams or another name than the one given.
const unsafePart = /^$|^\.\.?$|[<>:"|?*\x00-\x1f]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** Rejects whatever could be written outside the folder, and returns `/` separators. */
function safePath(name: string): string {
  const parts = name.split(/[\\/]/);
  // An archive marks a folder with a separator at the end.
  if (parts.length > 1 && parts.at(-1) === "") parts.pop();
  if (parts.some((part) => unsafePart.test(part))) fail("extension.unsafeEntry", { file: name });
  return parts.join("/");
}

function limit(): (size: number) => void {
  let entries = 0;
  let bytes = 0;
  return (size) => {
    entries += 1;
    bytes += size;
    if (entries > MAX_ENTRIES || bytes > MAX_BYTES) fail("extension.tooBig", {});
  };
}

/** The manifest may be at the top of the archive or in its only folder. */
function fromManifest(files: PackageFile[]): PackageFile[] {
  if (files.some(({ path }) => path === MANIFEST)) return files;
  const top = files[0]?.path.split("/")[0];
  const wrapped = files.every(({ path }) => path.startsWith(`${top}/`));
  if (!wrapped || !files.some(({ path }) => path === `${top}/${MANIFEST}`)) {
    return fail("extension.noManifest", {});
  }
  return files.map(({ path, bytes }) => ({ path: path.slice(top!.length + 1), bytes }));
}

export function readZip(archive: Uint8Array): PackageFile[] {
  const count = limit();
  let unpacked: Record<string, Uint8Array>;
  try {
    unpacked = unzipSync(archive, {
      filter: ({ name, size, originalSize }) => {
        safePath(name);
        count(Math.max(size, originalSize));
        return !/[\\/]$/.test(name);
      },
    });
  } catch (error) {
    if (error instanceof Error && "key" in error) throw error;
    return fail("extension.badArchive", {});
  }
  const files = Object.entries(unpacked).map(([name, bytes]) => ({ path: safePath(name), bytes }));
  // Where letter case does not count, the later of two would replace the file that was checked.
  const seen = new Set<string>();
  for (const { path } of files) {
    if (seen.has(path.toLowerCase())) fail("extension.unsafeEntry", { file: path });
    seen.add(path.toLowerCase());
  }
  return fromManifest(files);
}

export async function readFolder(files: FolderFiles, folder: string): Promise<PackageFile[]> {
  const count = limit();
  const found: PackageFile[] = [];
  async function walk(entries: Entry[], prefix: string): Promise<void> {
    for (const { name, path, isDir } of entries) {
      if (name === ".git") continue;
      const relative = safePath(prefix + name);
      // Refuses a link that leads out of the chosen folder.
      const real = await files.resolveInside(folder, relative);
      if (isDir) {
        count(0);
        await walk(await files.listDir(path), `${relative}/`);
      } else {
        const bytes = new Uint8Array(await files.readBytes(real));
        count(bytes.length);
        found.push({ path: relative, bytes });
      }
    }
  }
  const top = await files.listDir(folder);
  // Checked first, so that a folder picked by mistake is not read through.
  if (!top.some(({ name, isDir }) => !isDir && name === MANIFEST)) {
    fail("extension.noManifest", {});
  }
  await walk(top, "");
  return found;
}

function inMemory(files: PackageFile[]): ExtensionFiles {
  const contents = new Map(files.map(({ path, bytes }) => [`package/${path}`, bytes]));
  return {
    async listDir(dir) {
      const entries = new Map<string, Entry>();
      for (const path of contents.keys()) {
        if (!path.startsWith(`${dir}/`)) continue;
        const [name, ...rest] = path.slice(dir.length + 1).split("/");
        entries.set(name!, { name: name!, path: `${dir}/${name}`, isDir: rest.length > 0 });
      }
      // The root that the loader lists holds the one folder.
      if (dir === "") return [{ name: "package", path: "package", isDir: true }];
      return [...entries.values()];
    },
    async resolveInside(folder, relative) {
      const path = `${folder}/${relative}`;
      return contents.has(path) ? path : fail("extension.missingFile", { file: relative });
    },
    readFile: async (path) => new TextDecoder().decode(contents.get(path)),
  };
}

/** Checks the package the way the loader will once it is installed. */
export async function inspect(files: PackageFile[]): Promise<Extension> {
  const { extensions, problems } = await loadExtensions(inMemory(files), [""], "en");
  if (problems.length) throw problems[0]!.error;
  return extensions[0] ?? fail("extension.noManifest", {});
}

export interface Code {
  /** It has JavaScript of its own, which runs in a worker. */
  script: boolean;
  /** `setting` is where the user may name another program to run instead. */
  programs: { command: string; args: string[]; setting: string | undefined }[];
}

/** What installing an extension lets it run, or nothing for one that is only data. */
export function codeOf({ main, contributes }: Extension): Code | undefined {
  const declared = [...(contributes?.languageServers ?? []), ...(contributes?.runners ?? [])];
  if (main === undefined && !declared.length) return undefined;
  const programs = declared.map(({ command, args = [], pathSetting }) => ({
    command,
    args,
    setting: pathSetting,
  }));
  return { script: main !== undefined, programs };
}

/**
 * Installs what `confirm` agrees to, which is asked only about an extension that runs code.
 * Returns the name, or nothing when it was declined.
 */
export async function install(
  host: InstallHost,
  files: PackageFile[],
  installed: string[],
  confirm: (extension: Extension, code: Code) => Promise<boolean>,
): Promise<string | undefined> {
  const extension = await inspect(files);
  const { name } = extension;
  if (installed.some((other) => other.toLowerCase() === name.toLowerCase())) {
    fail("extension.duplicate", { name });
  }
  const code = codeOf(extension);
  if (code && !(await confirm(extension, code))) return undefined;
  await host.clear();
  for (const { path, bytes } of files) await host.stage(path, bytes);
  await host.commit(name);
  return name;
}
