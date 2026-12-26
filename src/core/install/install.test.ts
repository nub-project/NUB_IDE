import { strToU8, zipSync } from "fflate";
import { describe, expect, test, vi } from "vitest";
import { codeOf, inspect, install, readFolder, readZip, type FolderFiles } from "./index";

const manifest = (rest: object = {}) =>
  JSON.stringify({ name: "sample", version: "1.0.0", ...rest });

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));

const paths = (files: { path: string }[]) => files.map(({ path }) => path).sort();

const pack = (files: Record<string, string>) => readZip(zip(files));

function host() {
  const staged: string[] = [];
  return {
    staged,
    clear: vi.fn(async () => undefined),
    stage: vi.fn(async (path: string) => void staged.push(path)),
    commit: vi.fn(async () => undefined),
  };
}

describe("a zip", () => {
  test.each([
    "../x",
    "a/../../x",
    "..\\x",
    "a\\..\\..\\x",
    "/x",
    "\\x",
    "C:/x",
    "C:x",
    "a/./x",
    "a//x",
    "../",
    ".. /x",
    ".../x",
    "x.json:stream",
    "nul",
    "a/COM1.txt",
  ])("with the entry %j is refused", (entry) => {
    expect(() => pack({ "extension.json": manifest(), [entry]: "x" })).toThrow(entry);
  });

  test("with two names that differ only in case is refused", () => {
    const files = { "extension.json": manifest(), "Extension.JSON": manifest() };
    expect(() => pack(files)).toThrow("Extension.JSON");
  });

  test("gives its files, without the folders", () => {
    const files = pack({ "extension.json": manifest(), "l10n/": "", "l10n/en.json": "{}" });
    expect(paths(files)).toEqual(["extension.json", "l10n/en.json"]);
  });

  test("may wrap everything in one folder", () => {
    const files = pack({ "sample-1.0/extension.json": manifest(), "sample-1.0/a/b": "" });
    expect(paths(files)).toEqual(["a/b", "extension.json"]);
  });

  test("without a manifest is refused", () => {
    expect(() => pack({ "a/extension.json": manifest(), b: "" })).toThrow("extension.json");
  });

  test("that is damaged is refused", () => {
    expect(() => readZip(strToU8("not a zip"))).toThrow("zip");
  });

  test("with too many entries is refused", () => {
    const files = Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`f${i}`, ""]));
    expect(() => pack(files)).toThrow("too large");
  });
});

function folder(files: Record<string, string>, outside: string[] = []): FolderFiles {
  return {
    async listDir(dir) {
      const names = new Map<string, boolean>();
      for (const path of Object.keys(files)) {
        if (!path.startsWith(`${dir}/`)) continue;
        const [name, ...rest] = path.slice(dir.length + 1).split("/");
        names.set(name!, rest.length > 0);
      }
      return [...names].map(([name, isDir]) => ({ name, path: `${dir}/${name}`, isDir }));
    },
    async resolveInside(root, relative) {
      if (outside.includes(relative)) throw new Error("leads outside its folder");
      return `${root}/${relative}`;
    },
    readBytes: async (path) => strToU8(files[path]!).buffer as ArrayBuffer,
  };
}

describe("a folder", () => {
  const files = { "in/extension.json": manifest(), "in/a/b.json": "{}", "in/.git/HEAD": "" };

  test("gives every file but the repository", async () => {
    expect(paths(await readFolder(folder(files), "in"))).toEqual(["a/b.json", "extension.json"]);
  });

  test("with a link that leads out of it is refused", async () => {
    await expect(readFolder(folder(files, ["a"]), "in")).rejects.toThrow("outside");
  });

  test("without a manifest is not read", async () => {
    const files = folder({ "in/a": "" });
    const read = vi.spyOn(files, "readBytes");
    await expect(readFolder(files, "in")).rejects.toThrow("extension.json");
    expect(read).not.toHaveBeenCalled();
  });
});

describe("what an extension runs", () => {
  const codeIn = async (files: Record<string, string>) => codeOf(await inspect(pack(files)));

  test("is nothing for data alone", async () => {
    expect(await codeIn({ "extension.json": manifest() })).toBeUndefined();
  });

  test("lists the programs of servers and runners", async () => {
    const contributes = {
      languageServers: [{ language: "toy", command: "toyls", args: ["lsp"] }],
      runners: [{ language: "toy", command: "toy", pathSetting: "toy.path" }],
    };
    expect(await codeIn({ "extension.json": manifest({ contributes }) })).toEqual({
      script: false,
      programs: [
        { command: "toyls", args: ["lsp"], setting: undefined },
        { command: "toy", args: [], setting: "toy.path" },
      ],
    });
  });

  test("includes its own JavaScript", async () => {
    const files = { "extension.json": manifest({ main: "main.js" }), "main.js": "" };
    expect(await codeIn(files)).toEqual({ script: true, programs: [] });
  });
});

describe("installing", () => {
  const data = () => pack({ "extension.json": manifest(), "a.json": "{}" });
  const code = () =>
    pack({
      "extension.json": manifest({
        contributes: { runners: [{ language: "toy", command: "toy" }] },
      }),
    });

  test("stages every file of data without asking", async () => {
    const target = host();
    const confirm = vi.fn(async () => true);
    expect(await install(target, data(), [], confirm)).toBe("sample");
    expect(confirm).not.toHaveBeenCalled();
    expect(target.staged.sort()).toEqual(["a.json", "extension.json"]);
    expect(target.commit).toHaveBeenCalledWith("sample");
  });

  test("writes nothing when the warning is declined", async () => {
    const target = host();
    expect(await install(target, code(), [], async () => false)).toBeUndefined();
    expect(target.stage).not.toHaveBeenCalled();
    expect(target.commit).not.toHaveBeenCalled();
  });

  test("goes on when the warning is accepted", async () => {
    const target = host();
    expect(await install(target, code(), [], async () => true)).toBe("sample");
    expect(target.commit).toHaveBeenCalled();
  });

  test("refuses a name that is taken", async () => {
    const target = host();
    await expect(install(target, data(), ["Sample"], async () => true)).rejects.toThrow("sample");
    expect(target.stage).not.toHaveBeenCalled();
  });

  test.each([
    ["broken JSON", { "extension.json": "{" }, "JSON"],
    ["a missing file", { "extension.json": manifest({ main: "no.js" }) }, "no.js"],
    ["a path that leaves it", { "extension.json": manifest({ main: "../x.js" }) }, "outside"],
  ])("refuses %s", async (_, files, message) => {
    const target = host();
    await expect(install(target, pack(files), [], async () => true)).rejects.toThrow(message);
    expect(target.stage).not.toHaveBeenCalled();
  });
});
