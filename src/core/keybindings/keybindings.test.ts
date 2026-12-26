import { describe, expect, it } from "vitest";
import { formatKeybinding, keybindings, matchKeybinding } from ".";

function stroke(code: string, key: string, modifiers: Partial<KeyboardEvent> = {}) {
  const none = { ctrlKey: true, shiftKey: false, altKey: false, metaKey: false };
  return { ...none, ...modifiers, code, key };
}

const commandFor = (event: ReturnType<typeof stroke>) =>
  matchKeybinding(keybindings, event)?.command;

describe("keybindings", () => {
  // Code, the keys it types on the US and Ukrainian layouts, Shift.
  it.each([
    ["file.save", "KeyS", ["s", "і"], false],
    ["workbench.quickOpen", "KeyP", ["p", "з"], false],
    ["workbench.showCommands", "KeyP", ["P", "З"], true],
    ["workbench.searchFolder", "KeyF", ["F", "А"], true],
    ["editor.closeTab", "KeyW", ["w", "ц"], false],
    ["editor.split", "Backslash", ["\\", "ґ"], false],
    ["workbench.togglePanel", "Backquote", ["`", "'", "ґ"], false],
    ["workbench.toggleSideBar", "KeyB", ["b", "и"], false],
  ])("runs %s with %s on both layouts", (command, code, keys, shiftKey) => {
    for (const key of keys) expect(commandFor(stroke(code, key, { shiftKey }))).toBe(command);
  });

  it("requires exactly the declared modifiers", () => {
    expect(commandFor(stroke("KeyB", "b", { ctrlKey: false }))).toBeUndefined();
    expect(commandFor(stroke("KeyB", "b", { altKey: true }))).toBeUndefined();
    expect(commandFor(stroke("KeyB", "b", { shiftKey: true }))).toBeUndefined();
    expect(commandFor(stroke("KeyB", "b", { metaKey: true }))).toBeUndefined();
  });

  it("formats chords for tooltips", () => {
    expect(keybindings.map(formatKeybinding)).toEqual([
      "Ctrl+Shift+P",
      "Ctrl+P",
      "Ctrl+Shift+F",
      "Ctrl+B",
      "Ctrl+`",
      "Ctrl+N",
      "Ctrl+O",
      "Ctrl+S",
      "Ctrl+Shift+S",
      "Ctrl+W",
      "Ctrl+\\",
      "Ctrl+,",
    ]);
  });
});
