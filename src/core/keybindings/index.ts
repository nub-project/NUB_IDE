export interface Keybinding {
  command: string;
  // A KeyboardEvent.code value: the physical key, so every keyboard layout matches.
  code: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export type KeyStroke = Pick<KeyboardEvent, "code" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey">;

export const keybindings: Keybinding[] = [
  { command: "workbench.showCommands", code: "KeyP", ctrl: true, shift: true },
  { command: "workbench.quickOpen", code: "KeyP", ctrl: true },
  { command: "workbench.searchFolder", code: "KeyF", ctrl: true, shift: true },
  { command: "workbench.toggleSideBar", code: "KeyB", ctrl: true },
  { command: "workbench.togglePanel", code: "Backquote", ctrl: true },
  { command: "file.newUntitled", code: "KeyN", ctrl: true },
  { command: "file.open", code: "KeyO", ctrl: true },
  { command: "file.save", code: "KeyS", ctrl: true },
  { command: "file.saveAs", code: "KeyS", ctrl: true, shift: true },
  { command: "editor.closeTab", code: "KeyW", ctrl: true },
  { command: "editor.split", code: "Backslash", ctrl: true },
  { command: "workbench.openSettings", code: "Comma", ctrl: true },
];

// Modifiers match exactly: Windows reports AltGr as Ctrl+Alt, which must not fire Ctrl shortcuts.
export function matchKeybinding(bindings: Keybinding[], stroke: KeyStroke): Keybinding | undefined {
  return bindings.find(
    (binding) =>
      binding.code === stroke.code &&
      !!binding.ctrl === stroke.ctrlKey &&
      !!binding.shift === stroke.shiftKey &&
      !!binding.alt === stroke.altKey &&
      !stroke.metaKey,
  );
}

const keyNames: Record<string, string> = { Backquote: "`", Backslash: "\\", Comma: "," };

export function formatKeybinding({ code, ctrl, shift, alt }: Keybinding): string {
  const key = keyNames[code] ?? code.replace(/^(Key|Digit)/, "");
  return [ctrl && "Ctrl", shift && "Shift", alt && "Alt", key].filter(Boolean).join("+");
}
