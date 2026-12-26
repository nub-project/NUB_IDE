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
  { command: "workbench.toggleSideBar", code: "KeyB", ctrl: true },
  { command: "workbench.togglePanel", code: "Backquote", ctrl: true },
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

const keyNames: Record<string, string> = { Backquote: "`", Backslash: "\\" };

export function formatKeybinding({ code, ctrl, shift, alt }: Keybinding): string {
  const key = keyNames[code] ?? code.replace(/^(Key|Digit)/, "");
  return [ctrl && "Ctrl", shift && "Shift", alt && "Alt", key].filter(Boolean).join("+");
}
