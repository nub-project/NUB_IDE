# Manifest reference

`extension.json` is strict JSON. The files it points to (configurations, grammars, snippets, themes,
`localizations` files) may have comments and trailing commas. `l10n/<locale>.json` files are strict
JSON too, and a broken one stops the whole extension from loading.

**Unknown fields are ignored without a warning.** If something has no effect, check its spelling
against this page. VS Code fields that are not listed here, such as `markdownDescription`, `when` or
`firstLine`, do nothing.

Every path is relative to the extension folder, has to name an existing file and cannot lead
outside.

## Top level

| Field | | |
| --- | --- | --- |
| `name` | required | letters, digits, `.`, `_`, `-`; starts with a letter or digit; identifies the extension |
| `version` | required | text |
| `displayName` | | the name on screen |
| `description` | | shown in the Extensions view |
| `icon` | | a file; it is checked but not shown |
| `main` | | a JavaScript file, see [JavaScript API](javascript.md) |
| `contributes` | | see below |

## Translated strings

A string that is exactly `%key%` is replaced by `key` from `l10n/<locale>.json` of the extension,
falling back to `l10n/en.json`. This works in the manifest and in snippet files, but never under
`command` or `args`.

```json
{ "description": "%description%" }
```

`l10n/en.json`:

```json
{ "description": "A dark blue theme." }
```

## `contributes`

Each entry below is an array, except `configuration`.

### `languages`

| Field | | |
| --- | --- | --- |
| `id` | required | |
| `aliases` | | the first is the name on screen |
| `extensions` | | such as `".todo"`; the longest match wins |
| `filenames` | | whole file names, which win over extensions |
| `configuration` | | a VS Code language configuration |
| `icon` | | `{ "light": "…", "dark": "…" }` |

### `grammars`

| Field | | |
| --- | --- | --- |
| `scopeName` | required | |
| `path` | required | a TextMate grammar in JSON |
| `language` | | the language it highlights |
| `injectTo` | | scopes to inject into |
| `embeddedLanguages` | | accepted, has no effect |

### `snippets`

`language` and `path`, both required. The file is a VS Code snippet file:

```json
{ "Task": { "prefix": "task", "body": "[ ] ${1:what to do}", "description": "A new task" } }
```

`prefix` and `body` may be a string or an array. `scope` is ignored.

### `themes`

| Field | | |
| --- | --- | --- |
| `label` | required | the name on screen |
| `uiTheme` | required | `vs`, `vs-dark`, `hc-black` or `hc-light` |
| `path` | required | see [A theme](theme.md) |
| `id` | | what the settings store; the label when absent. A taken id is skipped |

### `configuration`

One object: `title` and `properties`. Each property is a setting in the settings tab and in
`settings.json`.

| Field | | |
| --- | --- | --- |
| `type` | required | `string`, `boolean`, `number` or `integer` |
| `default` | | |
| `description` | | |
| `enum` | | the choices of a `string` |

Keys are shared by everything, so start them with your extension's name. A key that the editor or an
earlier extension has is left out.

### `commands` and `keybindings`

`commands` need `main`. A keybinding names one of the extension's own commands or a command of the
editor.

A command is `command` (its id), `title` and optionally `category`. A keybinding is `command` and
`key`, written as `ctrl+shift+u`. A shortcut needs Ctrl or Alt, unless it is an F-key. Chords
(`ctrl+k ctrl+c`) are not supported. A command id of the editor or of an earlier extension cannot be
taken over.

### `languageServers`

| Field | | |
| --- | --- | --- |
| `language` | required | a language id; the first server of a language wins |
| `command` | required | a program name, without a path |
| `args` | | passed as they are |
| `pathSetting` | | a setting in which the user can give another program |
| `minVersion` | | checked by running the program with `--version` |
| `versionPattern` | | a regular expression whose first group is the version; by default the first `1.2`-like number |

### `runners`

`language` and `command` are required; `args` and `pathSetting` are optional and work as above.
`${file}` in an argument is replaced by the path of the file. The first runner of a language wins.

### `localizations`

`locale`, `name` and `path`, all required, see [A language pack](language-pack.md).
