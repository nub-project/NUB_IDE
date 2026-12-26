import { ManifestError, type Registry } from "../core/extensions";
import {
  loadHighlighting,
  type FileProblem,
  type Highlighting,
  type ThemeType,
} from "../core/highlight";
import { t } from "../core/i18n";
import { backend, describeError, isNotFound } from "./backend";

/** The pictures of every language that has them, by its id. */
export type Icons = Map<string, Record<ThemeType, string | undefined>>;

export const files = {
  ...backend,
  // The user has no extension folder until they add an extension.
  listDir: (path: string) =>
    backend.listDir(path).catch((error) => {
      if (isNotFound(error)) return [];
      throw error;
    }),
};

export const reason = (error: unknown) =>
  error instanceof ManifestError ? t(error.key, error.params) : describeError(error);

export const brokenFile = ({ extension, file, error }: FileProblem) =>
  t("extension.brokenFile", { name: extension, file, reason: reason(error) });

export async function loadInstalledExtensions(registry: Registry): Promise<{
  highlighting: Highlighting;
  icons: Icons;
  problems: string[];
}> {
  const highlighting = await loadHighlighting(files, registry.contributions);
  const problems = [
    ...registry.problems.map(({ folder, error }) =>
      t("extension.notLoaded", { name: folder, reason: reason(error) }),
    ),
    ...highlighting.problems.map(brokenFile),
  ];
  const icons = await loadIcons(highlighting);
  return { highlighting, icons, problems };
}

async function loadIcons({ languages }: Highlighting): Promise<Icons> {
  const icons: Icons = new Map();
  await Promise.all(
    languages.map(async ({ id, icon }) => {
      if (!icon) return;
      const [light, dark] = await Promise.all([loadImage(icon.light), loadImage(icon.dark)]);
      icons.set(id, { light, dark });
    }),
  );
  return icons;
}

// An icon that cannot be read leaves the file with the general one.
async function loadImage(path: string): Promise<string | undefined> {
  // An image element reads SVG only when the type says so.
  const type = path.toLowerCase().endsWith(".svg") ? "image/svg+xml" : "";
  const bytes = await backend.readBytes(path).catch(() => undefined);
  return bytes && URL.createObjectURL(new Blob([bytes], { type }));
}
