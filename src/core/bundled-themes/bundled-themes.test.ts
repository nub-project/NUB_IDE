import { expect, test } from "vitest";
import { contrast, theme, type ThemeType } from "../highlight/theme";

// Themes are not named here: the bundled languages test scans the sources for language names.
const shipped = import.meta.glob<Record<string, any>>("/extensions/themes/*.json", {
  import: "default",
  eager: true,
});
const contributed = shipped["/extensions/themes/extension.json"]!.contributes.themes as {
  id: string;
  uiTheme: string;
  path: string;
}[];

const terminal = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"].flatMap(
  (name) => [`terminal.ansi${name}`, `terminal.ansiBright${name}`],
);
const required = [
  // Everything the workbench falls back for.
  ...Object.keys(theme("dark").colors),
  "list.activeSelectionForeground",
  "editorSuggestWidget.selectedForeground",
  "terminal.background",
  "terminal.foreground",
  ...terminal,
];

const textOn: Record<string, string[]> = {
  foreground: [
    "editor.background",
    "sideBar.background",
    "panel.background",
    "menu.background",
    "editorWidget.background",
    "input.background",
    "list.hoverBackground",
    "list.inactiveSelectionBackground",
    "button.secondaryBackground",
    "inputValidation.errorBackground",
  ],
  "editor.foreground": ["editor.background"],
  descriptionForeground: ["sideBar.background", "panel.background", "menu.background"],
  focusBorder: ["editor.background", "sideBar.background", "menu.background"],
  errorForeground: ["editor.background"],
  "statusBar.foreground": ["statusBar.background"],
  "list.activeSelectionForeground": ["list.activeSelectionBackground"],
  "menu.selectionForeground": ["menu.selectionBackground"],
  "editorSuggestWidget.selectedForeground": ["editorSuggestWidget.selectedBackground"],
  "activityBar.foreground": ["activityBar.activeBackground"],
  "button.foreground": ["button.background"],
  "terminal.foreground": ["terminal.background"],
};

test("there are fifteen themes with ids of their own", () => {
  expect(new Set(contributed.map(({ id }) => id)).size).toBe(15);
});

test.each(contributed)("$id is complete and readable", ({ uiTheme, path }) => {
  const json = shipped[`/extensions/themes/${path}`]!;
  const own: Record<string, string> = json.colors;
  expect(required.filter((id) => !(id in own))).toEqual([]);

  const type: ThemeType = uiTheme === "vs" ? "light" : "dark";
  // Loading changes nothing, so what is checked here is what is shown.
  expect(theme(type, json).colors).toEqual(own);

  const hard = Object.entries(textOn).flatMap(([text, grounds]) =>
    grounds
      .filter((ground) => contrast(own[text]!, own[ground]!) < 4.5)
      .map((ground) => `${text} on ${ground}`),
  );
  expect(hard).toEqual([]);

  const background = own["editor.background"]!;
  for (const { scope, settings } of theme(type, json).tokenColors) {
    const min = scope!.includes("comment") ? 3 : 4.5;
    expect(contrast(settings.foreground!, background), String(scope)).toBeGreaterThanOrEqual(min);
  }
  for (const id of terminal) {
    const min = id.endsWith("Black") ? 3 : 4.5;
    expect(contrast(own[id]!, own["terminal.background"]!), id).toBeGreaterThanOrEqual(min);
  }
});
