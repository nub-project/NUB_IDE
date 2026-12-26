import { describe, expect, it } from "vitest";
import type { Contributions, Extension } from "../extensions";
import {
  createSettings,
  DamagedSettings,
  editorFields,
  extensionSections,
  valueOf,
  type SettingsFile,
} from ".";

function memory(initial?: string) {
  const disk = { text: initial };
  const file: SettingsFile = {
    read: async () => disk.text,
    write: async (text) => void (disk.text = text),
  };
  return { disk, file };
}

describe("settings file", () => {
  it("keeps a changed value for the next start", async () => {
    const { file } = memory();
    await createSettings(file).set("editor.fontSize", 18);
    expect(await createSettings(file).read()).toEqual({ "editor.fontSize": 18 });
  });

  it("keeps comments, unknown keys and hand edits", async () => {
    const { disk, file } = memory('\uFEFF{\n  // mine\n  "other": [1],\n}\n');
    const settings = createSettings(file);
    await settings.set("editor.wordWrap", true);
    disk.text = disk.text!.replace(/\b1\b/, "2");
    await settings.set("editor.minimap", false);
    expect(disk.text).toContain("// mine");
    expect(await settings.read()).toEqual({
      other: [2],
      "editor.wordWrap": true,
      "editor.minimap": false,
    });
  });

  it("treats a blank file as empty", async () => {
    expect(await createSettings(memory(" \n").file).read()).toEqual({});
  });

  it.each(['{ "editor.fontSize": 18', "[]", "null", "{} {}"])(
    "never writes over the damaged file %s",
    async (text) => {
      const { disk, file } = memory(text);
      const settings = createSettings(file);
      await expect(settings.read()).rejects.toThrow(DamagedSettings);
      await expect(settings.set("editor.fontSize", 20)).rejects.toThrow(DamagedSettings);
      expect(disk.text).toBe(text);
    },
  );

  it("saves again once the file is repaired", async () => {
    const { disk, file } = memory("{");
    const settings = createSettings(file);
    await expect(settings.set("a", 1)).rejects.toThrow();
    disk.text = "{}";
    await expect(settings.set("a", 2)).resolves.toEqual({ a: 2 });
  });

  it("does not write when the file cannot be read", async () => {
    const { disk, file } = memory("kept");
    file.read = () => Promise.reject(new Error("denied"));
    await expect(createSettings(file).set("a", 1)).rejects.toThrow("denied");
    expect(disk.text).toBe("kept");
  });

  it("can be waited for until changes are on disk", async () => {
    const { disk, file } = memory();
    const settings = createSettings(file);
    void settings.set("a", 1);
    await settings.flush();
    expect(disk.text).toContain('"a": 1');
  });

  it("applies changes made at once one after another", async () => {
    const { file } = memory();
    const settings = createSettings(file);
    await Promise.all([settings.set("a", 1), settings.set("b", 2)]);
    expect(await settings.read()).toEqual({ a: 1, b: 2 });
  });
});

describe("settings fields", () => {
  const [fontSize] = editorFields;

  it.each([undefined, "18", 18.5, 7, 41])("falls back to the default for %s", (value) => {
    expect(valueOf(fontSize, { "editor.fontSize": value })).toBe(13);
  });

  it("takes a stored value that suits the field", () => {
    expect(valueOf(fontSize, { "editor.fontSize": 18 })).toBe(18);
  });

  it("builds sections from extension configurations", () => {
    const extension = { name: "demo", displayName: "Demo" } as Extension;
    const configurations = [
      {
        extension,
        properties: {
          "demo.path": { type: "string", default: undefined },
          "demo.level": { type: "string", default: 3, enum: ["low", "high"] },
          "demo.count": { type: "integer", default: 2 },
          "editor.fontSize": { type: "boolean", default: true },
        },
      },
      {
        extension: { name: "late" } as Extension,
        properties: { "demo.path": { type: "string", default: "x" } },
      },
    ] as unknown as Contributions["configuration"];
    const sections = extensionSections(configurations);
    expect(sections).toEqual([
      {
        title: "Demo",
        fields: [
          { key: "demo.path", type: "string", default: "" },
          { key: "demo.level", type: "string", default: "low", options: ["low", "high"] },
          { key: "demo.count", type: "integer", default: 2 },
        ],
      },
    ]);
  });
});
