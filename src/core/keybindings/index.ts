export interface Keybinding {
  command: string;
  // A KeyboardEvent.code value: the physical key, so every keyboard layout matches.
  code: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export type KeyStroke = Pick<
  KeyboardEvent,
  "code" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey"
> &
  Partial<Pick<KeyboardEvent, "getModifierState">>;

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

// Modifiers match exactly, so that AltGr does not fire Ctrl shortcuts.
export function matchKeybinding(bindings: Keybinding[], stroke: KeyStroke): Keybinding | undefined {
  return bindings.find(
    (binding) =>
      binding.code === stroke.code &&
      !!binding.ctrl === stroke.ctrlKey &&
      !!binding.shift === stroke.shiftKey &&
      !!binding.alt === stroke.altKey &&
      !stroke.metaKey &&
      // Windows reports AltGr, which types letters, as Ctrl+Alt.
      !(binding.ctrl && binding.alt && stroke.getModifierState?.("AltGraph")),
  );
}

const keyNames: Record<string, string> = { Backquote: "`", Backslash: "\\", Comma: "," };

export function formatKeybinding({ code, ctrl, shift, alt }: Keybinding): string {
  const key = keyNames[code] ?? code.replace(/^(Key|Digit)/, "");
  return [ctrl && "Ctrl", shift && "Shift", alt && "Alt", key].filter(Boolean).join("+");
}

const namedCodes: Record<string, string> = {
  "`": "Backquote",
  "\\": "Backslash",
  ",": "Comma",
  ".": "Period",
  "/": "Slash",
  ";": "Semicolon",
  "'": "Quote",
  "[": "BracketLeft",
  "]": "BracketRight",
  "-": "Minus",
  "=": "Equal",
  enter: "Enter",
  escape: "Escape",
  space: "Space",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
  insert: "Insert",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
};

/**
 * A `key` as VS Code manifests write it, such as `ctrl+shift+u`. Nothing for a chord, an unknown
 * key, or one that would swallow typing: without Ctrl or Alt only F-keys are taken.
 */
export function parseKey(text: string): Omit<Keybinding, "command"> | undefined {
  const parts = text.toLowerCase().split("+");
  const key = parts.pop()!;
  if (parts.some((part) => !["ctrl", "shift", "alt"].includes(part))) return undefined;
  const code = /^[a-z]$/.test(key)
    ? `Key${key.toUpperCase()}`
    : /^\d$/.test(key)
      ? `Digit${key}`
      : /^f([1-9]|1\d)$/.test(key)
        ? key.toUpperCase()
        : Object.hasOwn(namedCodes, key)
          ? namedCodes[key]
          : undefined;
  const ctrl = parts.includes("ctrl");
  const alt = parts.includes("alt");
  if (code === undefined || !(ctrl || alt || /^F\d/.test(code))) return undefined;
  return { code, ctrl, alt, shift: parts.includes("shift") };
}
