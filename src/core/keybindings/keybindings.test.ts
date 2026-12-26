import { describe, expect, it } from "vitest";
import { formatKeybinding, keybindings, matchKeybinding } from ".";

function stroke(code: string, key: string, modifiers: Partial<KeyboardEvent> = {}) {
  const none = { ctrlKey: true, shiftKey: false, altKey: false, metaKey: false };
  return { ...none, ...modifiers, code, key };
}

const commandFor = (event: ReturnType<typeof stroke>) =>
  matchKeybinding(keybindings, event)?.command;

describe("keybindings", () => {
  it.each(["b", "и"])("toggles the side bar when KeyB types %s", (key) => {
    expect(commandFor(stroke("KeyB", key))).toBe("workbench.toggleSideBar");
  });

  it.each(["`", "'", "ґ"])("toggles the panel when Backquote types %s", (key) => {
    expect(commandFor(stroke("Backquote", key))).toBe("workbench.togglePanel");
  });

  it("requires exactly the declared modifiers", () => {
    expect(commandFor(stroke("KeyB", "b", { ctrlKey: false }))).toBeUndefined();
    expect(commandFor(stroke("KeyB", "b", { altKey: true }))).toBeUndefined();
    expect(commandFor(stroke("KeyB", "b", { shiftKey: true }))).toBeUndefined();
    expect(commandFor(stroke("KeyB", "b", { metaKey: true }))).toBeUndefined();
  });

  it("formats chords for tooltips", () => {
    expect(keybindings.map(formatKeybinding)).toEqual([
      "Ctrl+B",
      "Ctrl+`",
      "Ctrl+N",
      "Ctrl+O",
      "Ctrl+S",
      "Ctrl+Shift+S",
      "Ctrl+W",
    ]);
  });
});
