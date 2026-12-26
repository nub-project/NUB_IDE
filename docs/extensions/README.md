# Writing extensions for NUB IDE

An extension is a folder with an `extension.json`. It can add a language, a theme, a translation of
the interface, or commands written in JavaScript. Where it describes data, the format is the one of
VS Code, so grammars, snippets, language configurations and themes can be copied over. It does not
run VS Code extensions.

## Guides

- [Manifest reference](manifest.md)
- [A language with a server](language.md)
- [A theme](theme.md)
- [A language pack](language-pack.md)
- [JavaScript API](javascript.md)

## Examples

| Folder | What it shows |
| --- | --- |
| [examples/checklist](examples/checklist) | a language with highlighting, snippets, a server and a runner |
| [examples/checklist-server](examples/checklist-server) | the program that `checklist` runs; not an extension |
| [examples/blueprint-theme](examples/blueprint-theme) | a theme |
| [examples/deutsch](examples/deutsch) | a language pack |
| [examples/word-tools](examples/word-tools) | commands, a shortcut and a status bar item |

## Installing

Open the Extensions view and choose to install from a folder or from a zip. The same two actions are
in the command palette. A zip holds `extension.json` at its top or inside its only folder.

- The folder is copied into the application data folder. After changing the source, uninstall the
  extension and install it again.
- Before installing an extension with `main`, `languageServers` or `runners`, the editor lists what
  it will run and asks.
- A package is refused when its name is already taken, when it has more than 2000 files or 50 MB,
  or when a file name is not safe on Windows (`<>:"|?*`, a trailing dot or space, names such as
  `con`). `.git` folders are left out.
- An extension that does not load is shown with the reason and contributes nothing. A broken
  theme, grammar, snippet or configuration file is reported and skipped; the rest still works.
