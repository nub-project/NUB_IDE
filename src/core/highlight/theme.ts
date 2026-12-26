import { isObject } from "./json";

export type ThemeType = "light" | "dark";

export interface Theme {
  type: ThemeType;
  /** Every colour the workbench reads, by VS Code colour id, plus what the theme file sets. */
  colors: Record<string, string>;
  tokenColors: { scope?: string | string[]; settings: Record<string, string> }[];
}

const hexColor = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function channels(color: string): number[] {
  let digits = color.slice(1);
  if (digits.length < 6) digits = [...digits].map((digit) => digit + digit).join("");
  return [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16));
}

const hex = (values: number[]) =>
  "#" + values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("");

/** `amount` of `over` on top of `base`. */
function mix(base: string, over: string, amount: number): string {
  const top = channels(over);
  return hex(channels(base).map((value, i) => value + (top[i]! - value) * amount));
}

function luminance(color: string): number {
  const [r, g, b] = channels(color).map((value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** `preferred` if it can be seen on `background`, else black or white. */
function readableOn(background: string, preferred: string): string {
  if (contrast(preferred, background) >= 3) return preferred;
  return contrast("#000000", background) > contrast("#ffffff", background) ? "#000000" : "#ffffff";
}

const ansiNames = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"].flatMap(
  (name) => [name, `Bright${name}`],
);

// In the order of `ansiNames`; the defaults of VS Code.
const ansiColors: Record<ThemeType, string[]> = {
  dark: (
    "#000000 #666666 #cd3131 #f14c4c #0dbc79 #23d18b #e5e510 #f5f543 " +
    "#2472c8 #3b8eea #bc3fbc #d670d6 #11a8cd #29b8db #e5e5e5 #e5e5e5"
  ).split(" "),
  light: (
    "#000000 #666666 #cd3131 #cd3131 #00bc00 #14ce14 #949800 #b5ba00 " +
    "#0451a5 #0451a5 #bc05bc #bc05bc #0598bc #0598bc #555555 #a5a5a5"
  ).split(" "),
};

/** Fills every colour a theme file leaves out. */
function complete(type: ThemeType, own: Record<string, string>): Record<string, string> {
  const colors = { ...own };
  const set = (id: string, ...fallbacks: (string | undefined)[]) =>
    (colors[id] ??= fallbacks.find((color) => color !== undefined)!);
  const dark = type === "dark";

  const editor = set("editor.background", dark ? "#1e1e1e" : "#ffffff");
  const text = set("foreground", own["editor.foreground"], dark ? "#d4d4d4" : "#24242a");
  set("editor.foreground", text);
  const tint = (amount: number) => mix(editor, text, amount);
  const accent = set("focusBorder", dark ? "#4ea1d8" : "#1668a8");

  set("descriptionForeground", tint(0.72));
  set("errorForeground", dark ? "#f0695c" : "#b42318");
  set("editorWarning.foreground", dark ? "#f2bd5c" : "#8a5a00");
  set("selection.background", accent.slice(0, 7) + "55");

  const sideBar = set("sideBar.background", tint(0.03));
  const bar = set("activityBar.background", sideBar);
  set("activityBar.inactiveForeground", tint(0.6));
  const active = set("activityBar.activeBackground", accent);
  colors["activityBar.foreground"] = readableOn(active, own["activityBar.foreground"] ?? editor);
  set("panel.background", sideBar);
  const border = set("panel.border", own["sideBar.border"], tint(0.12));
  set("statusBar.background", bar);
  set("statusBar.foreground", colors.descriptionForeground);

  set("list.hoverBackground", tint(0.07));
  set("list.activeSelectionBackground", mix(editor, accent, 0.35));
  set("list.inactiveSelectionBackground", tint(0.12));
  set("input.background", bar);
  const menu = set("menu.background", own["editorWidget.background"], tint(0.06));
  set("menu.foreground", text);
  set("menu.border", own["editorWidget.border"], border);
  set("menu.selectionBackground", colors["list.activeSelectionBackground"]);
  set("menu.selectionForeground", text);
  set("editorWidget.background", menu);
  set("editorWidget.border", colors["menu.border"]);
  set("widget.shadow", dark ? "#00000066" : "#00000029");
  const button = set("button.background", accent);
  set("button.foreground", readableOn(button, "#ffffff"));
  set("button.secondaryBackground", tint(0.16));
  set("inputValidation.errorBackground", mix(editor, colors.errorForeground!, 0.25));
  set("scrollbarSlider.background", text.slice(0, 7) + "24");

  set("editorCursor.foreground", accent);
  set("editor.selectionBackground", colors["selection.background"]);
  set("editorLineNumber.foreground", tint(0.5));
  set("editorLineNumber.activeForeground", text);
  // Monaco's own are a blue that belongs to none of the themes.
  set("peekView.border", accent);
  set("peekViewTitle.background", menu);
  set("peekViewTitleLabel.foreground", text);
  set("peekViewTitleDescription.foreground", colors.descriptionForeground);
  set("peekViewEditor.background", editor);
  set("peekViewEditorGutter.background", colors["peekViewEditor.background"]);
  set("peekViewEditor.matchHighlightBackground", colors["selection.background"]);
  set("peekViewResult.background", colors["sideBar.background"]);
  set("peekViewResult.fileForeground", text);
  set("peekViewResult.lineForeground", colors.descriptionForeground);
  set("peekViewResult.matchHighlightBackground", colors["selection.background"]);
  set("peekViewResult.selectionBackground", colors["list.activeSelectionBackground"]);
  set("peekViewResult.selectionForeground", text);
  set("terminal.background", colors["panel.background"]);
  set("terminal.foreground", text);
  ansiNames.forEach((name, i) => set(`terminal.ansi${name}`, ansiColors[type][i]));
  return colors;
}

const colorEntries = (value: unknown) =>
  Object.fromEntries(
    Object.entries(Object(value)).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && hexColor.test(entry[1]),
    ),
  );

/** A VS Code theme file; without one, the neutral colours of `type`. */
export function theme(type: ThemeType, json: Record<string, unknown> = {}): Theme {
  const rules = Array.isArray(json.tokenColors) ? json.tokenColors.filter(isObject) : [];
  const tokenColors = rules.map(({ scope, settings }) => {
    const { fontStyle } = Object(settings);
    const { foreground, background } = colorEntries(settings);
    const scopes = typeof scope === "string" ? scope.split(",").map((s) => s.trim()) : scope;
    return {
      scope: scopes as string[] | undefined,
      settings: {
        ...(foreground && { foreground }),
        ...(background && { background }),
        ...(typeof fontStyle === "string" && { fontStyle }),
      },
    };
  });
  return { type, colors: complete(type, colorEntries(json.colors)), tokenColors };
}
