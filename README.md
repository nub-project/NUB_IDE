# NUB IDE

<p align='center'>
  <img src='assets/icon.svg' alt='NUB IDE icon' style="width:50%">
</p>

A lightweight desktop code editor with a small core and extensions, ready for Nickel, Udav and
Basil from the first start.

## Overview

NUB IDE is the editor for the [Nickel](https://github.com/nub-project/Nickel),
[Udav](https://github.com/nub-project/Udav) and [Basil](https://github.com/nub-project/Basil)
programming languages, and a general code editor you can shape to your own needs. The core knows
nothing about any particular language or theme: all of that comes from extensions, and the built-in
ones are loaded the same way as yours. It runs on Windows and Linux.

## Features

- Open a folder or a single file, and create and rename files or move them to the trash from the Explorer.
- Tabs, two editor groups, several cursors, folding, command palette and quick open.
- Search and replace in a file or across the whole folder, with regular expressions.
- Syntax highlighting and snippets, plus diagnostics, hover and more through language servers.
  JSON and Markdown are highlighted out of the box.
- Pictures open in a tab and can be zoomed.
- Built-in terminal with a choice of shell, and a button that runs the current file.
- Fifteen themes and an interface in English and Ukrainian.
- Protection from lost work: unsaved changes are confirmed, external changes are picked up, and
  autosave can be turned on.
- Extensions that add languages, themes, translations and JavaScript commands, installed from a
  folder or a zip.

## Technologies Used

- [Tauri 2](https://tauri.app/) and [Rust](https://www.rust-lang.org/) — the desktop shell, files,
  processes, terminal, search and file watching.
- [Svelte 5](https://svelte.dev/) and [TypeScript](https://www.typescriptlang.org/) — the interface
  and the editor logic.
- [Monaco Editor](https://microsoft.github.io/monaco-editor/) — text editing.
- [Shiki](https://shiki.style/) — highlighting with TextMate grammars.
- [xterm.js](https://xtermjs.org/) — the terminal view.
- [Vite](https://vite.dev/) and [Vitest](https://vitest.dev/) — building and testing.

## Getting Started

To get started with NUB IDE, follow these steps:

1. Download a build for your system from the
   [releases page](https://github.com/NikitaBerezhnyj/NUB_IDE/releases). If there is no release yet,
   build from source with the steps below.
2. Install [Node.js](https://nodejs.org/) 22.12 or newer, [Rust](https://rustup.rs/) 1.97 or newer
   and the [Tauri system packages](https://tauri.app/start/prerequisites/) for your platform.
3. Clone the repository and install the dependencies:

   ```sh
   git clone https://github.com/NikitaBerezhnyj/NUB_IDE.git
   cd NUB_IDE
   npm ci
   ```

4. Start the editor with `npm run tauri dev`, or build the packages with `npm run tauri build`.
5. To check, format or run programs, install the compiler of your language:
   [Nickel](https://github.com/nub-project/Nickel#install) 1.1.0,
   [Udav](https://github.com/nub-project/Udav#installation) 4.1.0 or
   [Basil](https://github.com/nub-project/Basil#installation) 3.0.0, or newer. Put it in `PATH` or
   set its path in Settings.

## Usage

Once the project is running, you can:

1. Open a folder from the Explorer or a file with `Ctrl+O`, and jump between files with `Ctrl+P`.
2. Find any command in the command palette, `Ctrl+Shift+P`.
3. Search the whole folder with `Ctrl+Shift+F`.
4. Run the current file with the run button, or work in the terminal, ``Ctrl+` ``.
5. Change the theme, language, font and autosave in Settings, `Ctrl+,`.
6. Install extensions in the Extensions view, or write your own with the
   [author guide](docs/extensions/README.md).

## License & Community Guidelines

- [License](LICENSE) — project license.
- [Code of Conduct](CODE_OF_CONDUCT.md) — expected behavior for contributors.
- [Contributing Guide](CONTRIBUTING.md) — how to help the project.
- [Security Policy](SECURITY.md) — reporting security issues.
