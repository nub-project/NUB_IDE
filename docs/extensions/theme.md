# A theme

The example [examples/blueprint-theme](examples/blueprint-theme) is a manifest and one theme file.
Install it, then run **Color Theme…** from the command palette and choose Blueprint.

```json
"contributes": {
  "themes": [
    { "id": "blueprint", "label": "Blueprint", "uiTheme": "vs-dark", "path": "blueprint.json" }
  ]
}
```

The file is a VS Code colour theme with `colors` and `tokenColors`.

- Colours are hexadecimal (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`). Anything else is ignored.
- `include` and a `tokenColors` path to a `.tmTheme` file are not supported.
- `vs` and `hc-light` are light themes, `vs-dark` and `hc-black` dark ones.

## Colours of the window

Colour ids are those of VS Code. A colour you leave out is derived from the ones you set, so a
theme can be as short as the example. These have the widest effect:

| Id | |
| --- | --- |
| `editor.background`, `editor.foreground` | the editor, and the base of the derived colours |
| `focusBorder` | the accent: focus, cursor, selection, buttons |
| `sideBar.background`, `activityBar.background`, `panel.background`, `statusBar.background` | the parts of the window |
| `list.activeSelectionBackground`, `list.hoverBackground` | lists |
| `menu.background`, `editorWidget.background`, `input.background` | menus, popups and fields |
| `terminal.background`, `terminal.foreground`, `terminal.ansiRed`, … | the terminal |

[standard-dark](../../extensions/themes/standard-dark.json) sets nearly everything and can be copied
as a starting point.

Check that text stays readable: 4.5:1 is a good minimum contrast for the text on its background.
