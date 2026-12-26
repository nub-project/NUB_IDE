import { Channel, invoke } from "@tauri-apps/api/core";
import { appDataDir, join, resourceDir } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Entry, FileSystem } from "../core/explorer";
import type { InstallHost } from "../core/install";
import { t, type MessageKey } from "../core/i18n";
import type { ServerEvent, ServerHost } from "../core/lsp";
import type { Program } from "../core/runners";
import type { Changes } from "../core/watching";
import type { Found, OpenFile, Query, Replaced, ReplaceIO } from "../core/search";

export const backend = {
  listDir: (path: string) => invoke<Entry[]>("list_dir", { path }),
  listFiles: (path: string) =>
    invoke<{ files: string[]; truncated: boolean }>("list_files", { path }),
  search: (root: string, query: Query, open: OpenFile[]) =>
    invoke<Found>("search_folder", { root, query, open }),
  replace: (({ root, query, replacement }, open, write) =>
    invoke<Replaced>("replace_in_folder", {
      root,
      query,
      replacement,
      open,
      write,
    })) as ReplaceIO["replace"],
  readFile: (path: string) => invoke<string>("read_file", { path }),
  startWatching: (on: (changes: Changes) => void) => {
    const changes = new Channel<Changes>();
    changes.onmessage = on;
    return invoke<void>("start_watching", { changes });
  },
  setWatched: (folder: string | null, others: string[]) =>
    invoke<void>("set_watched", { folder, others }),
  startTerminal: async (
    folder: string | null,
    run: Program | undefined,
    shell: string | undefined,
    size: { cols: number; rows: number },
    on: (event: ArrayBuffer | number) => void,
  ) => {
    const events = new Channel<ArrayBuffer | number>();
    events.onmessage = on;
    const [id, name] = await invoke<[number, string]>("start_terminal", {
      folder,
      run: run && { path: run.path, args: run.args },
      shell,
      ...size,
      events,
    });
    return { id, name };
  },
  listShells: () => invoke<string[]>("list_shells"),
  writeTerminal: (id: number, data: string) => invoke<void>("write_terminal", { id, data }),
  resizeTerminal: (id: number, cols: number, rows: number) =>
    invoke<void>("resize_terminal", { id, cols, rows }),
  closeTerminal: (id: number) => invoke<void>("close_terminal", { id }),
  readBytes: (path: string) => invoke<ArrayBuffer>("read_bytes", { path }),
  readImage: async (path: string) =>
    URL.createObjectURL(new Blob([await invoke<ArrayBuffer>("read_bytes", { path })])),
  resolveInside: (folder: string, relative: string) =>
    invoke<string>("resolve_inside", { folder, relative }),
  // Built-in ones first: of two extensions with one name the first wins.
  extensionRoots: async () =>
    Promise.all([resourceDir(), appDataDir()].map(async (dir) => join(await dir, "extensions"))),
  writeFile: (path: string, contents: string) => invoke<void>("write_file", { path, contents }),
  createFile: (parent: string, name: string) => invoke<string>("create_file", { parent, name }),
  createDir: (parent: string, name: string) => invoke<string>("create_dir", { parent, name }),
  rename: (path: string, name: string) => invoke<string>("rename", { path, name }),
  moveToTrash: (path: string) => invoke<void>("move_to_trash", { path }),
  pickFolder: () => invoke<string | null>("pick_folder"),
  pickFile: () => invoke<string | null>("pick_file"),
  pickZip: () => invoke<string | null>("pick_zip"),
  installHost: {
    clear: () => invoke<void>("clear_staging"),
    stage: (path, bytes) => {
      const name = new TextEncoder().encode(`${path}\0`);
      const body = new Uint8Array(name.length + bytes.length);
      body.set(name);
      body.set(bytes, name.length);
      return invoke<void>("stage_file", body);
    },
    commit: (name) => invoke<void>("commit_extension", { name }),
  } satisfies InstallHost,
  pickSavePath: (folder: string | null, name: string) =>
    invoke<string | null>("pick_save_path", { folder, name }),
  onCloseRequested: (confirm: () => Promise<boolean>) =>
    getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await confirm())) event.preventDefault();
    }),
  // The native title bar.
  setWindowTheme: (theme: "light" | "dark") => getCurrentWindow().setTheme(theme),
  settingsPath: () => invoke<string>("settings_path"),
  launchTarget: () => invoke<Entry | null>("launch_target"),
  recentFolders: () => invoke<string[]>("recent_folders"),
  rememberFolder: (path: string) => invoke<string[]>("remember_folder", { path }),
  forgetFolder: (path: string) => invoke<string[]>("forget_folder", { path }),
  findProgram: ((command, configured, versionArgs) =>
    invoke("find_program", { command, configured, versionArgs })) as ServerHost["find"],
  startServer: (async (path, args, on) => {
    const events = new Channel<ServerEvent>();
    events.onmessage = on;
    const id = await invoke<number>("start_server", { path, args, events });
    return {
      send: (message) => invoke<void>("send_to_server", { id, message }),
      stop: () => invoke<void>("stop_server", { id }),
    };
  }) as ServerHost["start"],
} satisfies FileSystem & Record<string, unknown>;

interface FileError {
  kind: "notFound" | "exists" | "denied" | "invalidName" | "binary" | "encoding" | "other";
  path: string;
  message: string;
}

const isFileError = (error: unknown): error is FileError =>
  typeof error === "object" && error !== null && "kind" in error && "path" in error;

export function isNotFound(error: unknown): boolean {
  return isFileError(error) && error.kind === "notFound";
}

export function alreadyExists(error: unknown): boolean {
  return isFileError(error) && error.kind === "exists";
}

export function describeError(error: unknown): string {
  if (!isFileError(error)) return t("error.unexpected", { message: String(error) });
  const key: MessageKey = `error.${error.kind}`;
  const name = error.path.split(/[\\/]/).filter(Boolean).at(-1) ?? error.path;
  return t(key, { name, message: error.message });
}
