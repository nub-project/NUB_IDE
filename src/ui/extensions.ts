import { loadExtensions, ManifestError, type Problem, type Registry } from "../core/extensions";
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

export async function loadInstalledExtensions(): Promise<Registry> {
  return loadExtensions(files, await backend.extensionRoots(), "en");
}

export function describeProblem({ folder, error }: Problem): string {
  const reason = error instanceof ManifestError ? error.message : describeError(error);
  return t("extension.notLoaded", { name: folder, reason });
}
