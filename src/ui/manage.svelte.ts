import type { Extension } from "../core/extensions";
import { t } from "../core/i18n";
import { install, readFolder, readZip, type Code, type PackageFile } from "../core/install";
import { disabledExtensions, disabledKey } from "../core/settings";
import { backend } from "./backend";
import { reason } from "./extensions";
import { settings } from "./settings.svelte";
import { ask, reloadExtensions, saveSetting, tell, workspace } from "./workspace.svelte";

export const manager = $state({
  busy: false,
  // The extension whose details are shown, by its folder.
  open: undefined as string | undefined,
});

// One at a time: they share the staging folder and the list of disabled names.
async function exclusive(action: () => Promise<void>): Promise<void> {
  if (manager.busy) return;
  manager.busy = true;
  try {
    await action();
  } catch (error) {
    tell(reason(error));
  } finally {
    manager.busy = false;
  }
}

// The notice would otherwise keep what was wrong with what is gone.
function reload(): Promise<void> {
  workspace.notice = undefined;
  return reloadExtensions();
}

async function setDisabled(name: string, off: boolean): Promise<boolean> {
  const disabled = disabledExtensions(settings.stored);
  if (disabled.includes(name) === off) return true;
  const next = off ? [...disabled, name] : disabled.filter((other) => other !== name);
  return saveSetting(disabledKey, next);
}

function programLine({ command, args, setting }: Code["programs"][number]): string {
  const quoted = args.map((arg) => (/^$|\s/.test(arg) ? JSON.stringify(arg) : arg));
  const program = [command, ...quoted].join(" ");
  return setting ? t("extensions.programSetting", { program, setting }) : program;
}

export function codeLines({ script, programs }: Code): string[] {
  return [...(script ? [t("extensions.script")] : []), ...programs.map(programLine)];
}

async function confirmCode(extension: Extension, code: Code): Promise<boolean> {
  const name = extension.displayName ?? extension.name;
  const answer = await ask({
    title: t("extensions.installTitle", { name }),
    message: t("extensions.installMessage"),
    items: codeLines(code),
    choices: [
      { id: "cancel", label: t("dialog.cancel") },
      { id: "install", label: t("extensions.install") },
    ],
  });
  return answer === "install";
}

function installFrom(
  pick: () => Promise<string | null>,
  read: (path: string) => Promise<PackageFile[]>,
): Promise<void> {
  return exclusive(async () => {
    const path = await pick();
    const registry = workspace.extensions;
    if (path === null || !registry) return;
    const installed = registry.extensions.map(({ name }) => name);
    const name = await install(backend.installHost, await read(path), installed, confirmCode);
    if (name === undefined) return;
    // It may have been disabled before it was removed by hand.
    await setDisabled(name, false);
    await reload();
    const added = workspace.extensions?.extensions.find((extension) => extension.name === name);
    manager.open = added?.folder;
  });
}

export const installFromFolder = () =>
  installFrom(backend.pickFolder, (path) => readFolder(backend, path));

export const installFromZip = () =>
  installFrom(backend.pickZip, async (path) =>
    readZip(new Uint8Array(await backend.readBytes(path))),
  );

export function toggle({ name, enabled }: Extension): Promise<void> {
  return exclusive(async () => {
    if (await setDisabled(name, enabled)) await reload();
  });
}

/** `name` is absent for a folder that did not load. */
export function uninstall(folder: string, label: string, name?: string): Promise<void> {
  return exclusive(async () => {
    const answer = await ask({
      title: t("extensions.uninstallTitle", { name: label }),
      message: t("delete.restore"),
      choices: [
        { id: "cancel", label: t("dialog.cancel") },
        { id: "uninstall", label: t("extensions.uninstall"), danger: true },
      ],
    });
    if (answer !== "uninstall") return;
    await backend.moveToTrash(folder);
    if (name !== undefined) await setDisabled(name, false);
    await reload();
  });
}
