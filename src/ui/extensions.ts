import { loadExtensions, ManifestError, type Registry } from "../core/extensions";
import { loadHighlighting, type Highlighting } from "../core/highlight";
import { t } from "../core/i18n";
import { backend, describeError, isNotFound } from "./backend";

const files = {
  ...backend,
  // The user has no extension folder until they add an extension.
  listDir: (path: string) =>
    backend.listDir(path).catch((error) => {
      if (isNotFound(error)) return [];
      throw error;
    }),
};

const reason = (error: unknown) =>
  error instanceof ManifestError ? error.message : describeError(error);

export async function loadInstalledExtensions(): Promise<{
  registry: Registry;
  highlighting: Highlighting;
  /** A picture for every language that has one, by its id. */
  icons: Map<string, string>;
  problems: string[];
}> {
  const registry = await loadExtensions(files, await backend.extensionRoots(), "en");
  const highlighting = await loadHighlighting(files, registry.contributions);
  const problems = [
    ...registry.problems.map(({ folder, error }) =>
      t("extension.notLoaded", { name: folder, reason: reason(error) }),
    ),
    ...highlighting.problems.map(({ extension, file, error }) =>
      t("extension.brokenFile", { name: extension, file, reason: reason(error) }),
    ),
  ];
  const icons = await loadIcons(highlighting);
  return { registry, highlighting, icons, problems };
}

async function loadIcons({ languages, theme }: Highlighting): Promise<Map<string, string>> {
  const icons = new Map<string, string>();
  await Promise.all(
    languages.map(async ({ id, icon }) => {
      const path = icon?.[theme.type];
      if (path === undefined) return;
      // An image element reads SVG only when the type says so.
      const type = path.toLowerCase().endsWith(".svg") ? "image/svg+xml" : "";
      // An icon that cannot be read leaves the file with the general one.
      const bytes = await backend.readBytes(path).catch(() => undefined);
      if (bytes) icons.set(id, URL.createObjectURL(new Blob([bytes], { type })));
    }),
  );
  return icons;
}
