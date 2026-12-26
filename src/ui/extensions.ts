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
  return { registry, highlighting, problems };
}
