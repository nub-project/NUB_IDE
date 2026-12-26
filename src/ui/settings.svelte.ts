import { t } from "../core/i18n";
import { createSettings, DamagedSettings, type Value } from "../core/settings";
import { backend, describeError, isNotFound } from "./backend";

export const settings = $state({
  // What the file holds; `valueOf` turns it into the value of a field.
  stored: {} as Record<string, unknown>,
  problem: undefined as string | undefined,
  path: undefined as string | undefined,
});

const store = createSettings({
  async read() {
    settings.path ??= await backend.settingsPath();
    return backend.readFile(settings.path).catch((error) => {
      if (isNotFound(error)) return undefined;
      throw error;
    });
  },
  write: async (text) => backend.writeFile(settings.path!, text),
});

const describe = (error: unknown) =>
  error instanceof DamagedSettings
    ? t("settings.damaged")
    : t("settings.unreadable", { reason: describeError(error) });

export async function loadSettings(): Promise<void> {
  try {
    settings.stored = await store.read();
    settings.problem = undefined;
  } catch (error) {
    settings.problem = describe(error);
  }
}

export const flushSettings = () => store.flush();

/** Where every feature saves its choices. Throws when the file cannot be written. */
export async function writeSetting(key: string, value: Value | string[]): Promise<void> {
  try {
    settings.stored = await store.set(key, value);
    settings.problem = undefined;
  } catch (error) {
    if (!(error instanceof DamagedSettings)) throw error;
    settings.problem = describe(error);
    throw new Error(settings.problem);
  }
}
