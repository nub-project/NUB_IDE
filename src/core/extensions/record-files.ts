import type { ExtensionFiles } from ".";

/** For tests: the files of `import.meta.glob`, by full path, as a file system. */
export function recordFiles(record: Record<string, string>): ExtensionFiles {
  return {
    async listDir(folder) {
      const entries = new Map<string, boolean>();
      for (const path of Object.keys(record)) {
        if (!path.startsWith(`${folder}/`)) continue;
        const [name, ...rest] = path.slice(folder.length + 1).split("/");
        entries.set(name!, rest.length > 0);
      }
      return [...entries].map(([name, isDir]) => ({ name, isDir, path: `${folder}/${name}` }));
    },
    async resolveInside(folder, relative) {
      const path = `${folder}/${relative}`;
      if (!(path in record)) throw new Error(`${path} does not exist`);
      return path;
    },
    async readFile(path) {
      return record[path]!;
    },
  };
}
