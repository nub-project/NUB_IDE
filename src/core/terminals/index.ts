export interface Session {
  key: number;
  name: string;
}

export interface Sessions {
  list: Session[];
  active: number | undefined;
  lastKey: number;
}

export function add(sessions: Sessions): number {
  const key = ++sessions.lastKey;
  sessions.list.push({ key, name: "" });
  sessions.active = key;
  return key;
}

export function remove(sessions: Sessions, key: number): void {
  const at = sessions.list.findIndex((session) => session.key === key);
  if (at < 0) return;
  sessions.list.splice(at, 1);
  if (sessions.active !== key) return;
  sessions.active = (sessions.list[at] ?? sessions.list[at - 1])?.key;
}

const ansi = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"];

/** The colours of a terminal, by the names xterm.js gives them, from those of a theme. */
export function terminalColors(colors: Record<string, string>): Record<string, string> {
  const get = (id: string) => colors[id]!;
  const found: Record<string, string> = {
    background: get("terminal.background"),
    foreground: get("terminal.foreground"),
    cursor: colors["terminalCursor.foreground"] ?? get("terminal.foreground"),
    selectionBackground: colors["terminal.selectionBackground"] ?? get("selection.background"),
  };
  const slider = colors["scrollbarSlider.background"];
  if (slider) found.scrollbarSliderBackground = slider;
  for (const name of ansi) {
    found[name.toLowerCase()] = get(`terminal.ansi${name}`);
    found[`bright${name}`] = get(`terminal.ansiBright${name}`);
  }
  return found;
}

type Chord = Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey">;

/** Whether the chord is for the clipboard of the page and not for the program. */
export function isClipboardChord(chord: Chord, hasSelection: boolean): boolean {
  if (!chord.ctrlKey || chord.altKey) return false;
  return chord.code === "KeyV" || (chord.code === "KeyC" && hasSelection);
}
