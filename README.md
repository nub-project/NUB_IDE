# <img src="assets/icon.svg" alt="" width="40" align="top"> NUB IDE

A light desktop code editor with a small core that extensions fill in. Out of the box it supports
the [Nickel](https://github.com/nub-project/Nickel), [Udav](https://github.com/nub-project/Udav) and
[Basil](https://github.com/nub-project/Basil) languages, and you can add your own language, theme or
interface translation without changing the editor. It runs on Windows and Linux.

## Install

Download a file from the [releases page](https://github.com/NikitaBerezhnyj/NUB_IDE/releases):

| Platform | File |
| --- | --- |
| Windows, installer | `nub-ide-v<version>-windows-x64-setup.exe` |
| Windows, portable | `nub-ide-v<version>-windows-x64.zip` |
| Linux, any distribution | `nub-ide-v<version>-linux-x64.AppImage` |
| Debian, Ubuntu | `nub-ide-v<version>-linux-x64.deb` |
| Fedora | `nub-ide-v<version>-linux-x64.rpm` |

- Unpack the portable zip whole: the `extensions` folder has to stay next to the program.
- Make the AppImage executable before the first start. Install a `.deb` or `.rpm` with your package
  manager.

If there is no release yet, [build from source](#build-from-source).

## Features

- **Files.** Open a folder or a single file; create, rename and move to the trash from the
  Explorer. Line endings and the BOM are kept as they were. Binary files and files that are not
  UTF-8 are not opened, so they cannot be damaged.
- **No lost work.** You are asked before unsaved changes are closed, a failed save is reported, and
  changes made outside the editor are picked up. Autosave is available and off by default.
- **Editing.** Tabs, two editor groups, find and replace, several cursors, folding, search and
  replace across the folder (case, whole word, regular expressions, respects `.gitignore`), command
  palette and quick open.
- **Languages.** Highlighting and snippets for every language an extension adds. With a language
  server also diagnostics and hover, and, where the server offers them, go to definition,
  formatting, completion and symbols.
- **Run and terminal.** A real terminal (PowerShell on Windows, `$SHELL` on Linux), and a button
  that runs the current file when its language says how.
- **Appearance.** Fifteen themes; the interface in English and Ukrainian.
- **Session.** The folder, tabs, cursors and panel sizes come back after a restart.

## Shortcuts

These work on any keyboard layout, the Ukrainian one included, because they follow the physical key.

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+P` | Command palette |
| `Ctrl+P` | Go to file |
| `Ctrl+Shift+F` | Search in folder |
| `Ctrl+N` | New untitled file |
| `Ctrl+O` | Open file |
| `Ctrl+S` | Save |
| `Ctrl+Shift+S` | Save as |
| `Ctrl+W` | Close tab |
| `Ctrl+\` | Split editor |
| `Ctrl+B` | Show or hide the side bar |
| ``Ctrl+` `` | Show or hide the bottom panel |
| `Ctrl+,` | Settings |
| `F2`, `Delete` | In the Explorer: rename, move to the trash |

In the editor:

| Shortcut | Action |
| --- | --- |
| `Ctrl+F`, `Ctrl+H` | Find, replace |
| `Ctrl+D` | Add the next match to the selection |
| `Alt+Click` | Add a cursor |
| `Ctrl+/` | Comment or uncomment the line |
| `Ctrl+]`, `Ctrl+[` | Indent, outdent |
| `Ctrl+G` | Go to line |
| `F12` | Go to definition |
| `Shift+Alt+F` | Format the file |
| `Ctrl+Shift+O` | Go to symbol |
| `F8` | Go to the next problem |

## Settings

`Ctrl+,` opens the settings: theme, interface language, font size, tab size, line wrapping, minimap,
autosave and whatever settings extensions add. They are stored in `settings.json` in the
application data folder, and the settings tab can open that file. There are no per-folder settings,
so a project cannot change which programs the editor runs.

The theme can also be chosen, with a preview, by the **Color Theme…** command.

## Language setup

The compilers are not part of the editor. Highlighting and snippets work without them; diagnostics,
hover, formatting and running need the compiler.

| Language | Files | Minimum version | Setting | What it needs |
| --- | --- | --- | --- | --- |
| [Nickel](https://github.com/nub-project/Nickel#install) | `.nl` | 1.1.0 | `nickel.path` | to run programs, also clang 15 or later and a C compiler (MinGW-w64 gcc on Windows) |
| [Udav](https://github.com/nub-project/Udav#installation) | `.udav` | 4.1.0 | `udav.path` | Python 3.12 or later |
| [Basil](https://github.com/nub-project/Basil#installation) | `.basil` | 3.0.0 | `basil.path` | Python 3.12 or later |

Either put the compiler in `PATH` or set its full path in Settings. The setting takes one program,
not a command with arguments; on Windows a `.cmd` file works too. Restart the editor after changing
`PATH`. If a compiler is missing or too old, the editor says so.

## Extensions

An extension is a folder with an `extension.json` that adds a language, a theme, a translation or
JavaScript commands. Data uses the VS Code formats, so grammars, snippets and themes can be copied
over, but VS Code extensions do not run as they are.

Install one from a folder or a zip in the Extensions view. Before installing an extension that runs
code, the editor lists what it will run and asks.

To write one, start with the [author guide and examples](docs/extensions/README.md).

## Build from source

You need:

- [Node.js](https://nodejs.org/) 22.12 or newer;
- [Rust](https://rustup.rs/) 1.97 or newer;
- the [Tauri system packages](https://tauri.app/start/prerequisites/) for your platform.

```sh
git clone https://github.com/NikitaBerezhnyj/NUB_IDE.git
cd NUB_IDE
npm ci
npm run tauri dev
```

| Command | What it does |
| --- | --- |
| `npm run tauri dev` | start the editor for development |
| `npm run check` | type checks, formatting, lints and all tests |
| `npm run tauri build` | build the program and packages into `src-tauri/target/release` |

## License

[MIT](LICENSE)
