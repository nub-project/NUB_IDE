import { describe, expect, it } from "vitest";
import { theme } from "../highlight/theme";
import { add, isClipboardChord, remove, terminalColors, type Sessions } from ".";

const sessions = (): Sessions => ({ list: [], active: undefined, lastKey: 0 });
const keys = ({ list }: Sessions) => list.map((session) => session.key);

describe("terminals", () => {
  it("shows the newest one and never numbers two alike", () => {
    const all = sessions();
    add(all);
    add(all);
    remove(all, 2);
    add(all);
    expect([keys(all), all.active]).toEqual([[1, 3], 3]);
  });

  it("shows a neighbour of a closed one", () => {
    const all = sessions();
    [1, 2, 3].forEach(() => add(all));
    all.active = 2;
    remove(all, 2);
    expect(all.active).toBe(3);
    remove(all, 3);
    expect(all.active).toBe(1);
    remove(all, 1);
    expect(all.active).toBeUndefined();
  });

  it("stays on the shown one when another is closed", () => {
    const all = sessions();
    add(all);
    add(all);
    remove(all, 1);
    expect(all.active).toBe(2);
  });

  it("has every colour even when the theme names none", () => {
    for (const type of ["dark", "light"] as const) {
      const colors = terminalColors(theme(type).colors);
      expect(Object.values(colors)).toHaveLength(21);
      expect(Object.values(colors).every(Boolean)).toBe(true);
    }
    const own = theme("dark", { colors: { "terminal.ansiRed": "#ff0000" } });
    expect(terminalColors(own.colors).red).toBe("#ff0000");
  });

  it("leaves copy and paste to the page, and the interrupt to the program", () => {
    const ctrl = (code: string) => ({ code, ctrlKey: true, altKey: false });
    expect(isClipboardChord(ctrl("KeyV"), false)).toBe(true);
    expect(isClipboardChord(ctrl("KeyC"), true)).toBe(true);
    expect(isClipboardChord(ctrl("KeyC"), false)).toBe(false);
    expect(isClipboardChord({ ...ctrl("KeyV"), altKey: true }, false)).toBe(false);
  });
});
