# TODO

## chore: project skeleton

- [x] chore: replace the old app with a Tauri 2, Svelte and TypeScript skeleton
  - Do: remove the old app completely (git history keeps it). New skeleton per docs/SPEC.md and the layout in AGENTS.md: Vite, Svelte 5, TS strict, vitest, svelte-check, prettier, a `npm run check` script that runs everything including cargo fmt, clippy and test. Own identifier, a real CSP (Monaco workers and wasm must work), app icon from `../assets/icon` (`tauri icon`), keep the Cascadia Code and Fixel files that the new app needs (`public/fonts/` of the old one), MIT LICENSE (NikitaBerezhnyj, 2026), `.gitignore`.
  - Do: `tools/drive.mjs`, a small script that starts the built or dev app with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>`, connects with `playwright-core` over CDP, takes screenshots, sends keys and clicks, and closes only what it started. Document usage in its header.
  - Do: vitest must fail when no test file matches (no `passWithNoTests`); later task checks rely on it.
  - Done when: `npm run check` passes, `npm run tauri build -- --no-bundle` succeeds and `tools/drive.mjs` produces a screenshot of the window.
  - Check: `npm run check`

## feat: editing core

- [x] feat: add the workbench layout and interface strings
  - Do: activity bar (Explorer, Search, Extensions), resizable and hideable side bar, editor area, resizable bottom panel, status bar; a command registry that menus, buttons and shortcuts all use; shortcuts matched by `KeyboardEvent.code`; `t()` with an English catalogue; theme variables with one temporary dark palette; Fixel and Cascadia Code bundled. Load `design-registry` and `impeccable`: conventional IDE layout, its own visual identity, not a VS Code copy. Record the look in the registry row "NUB IDE".
  - Done when: the empty workbench looks finished, panels resize and toggle with `Ctrl+B` and `` Ctrl+` `` on both English and Ukrainian layouts.
- [x] feat: open a folder and manage files in the explorer
  - Do: Rust commands for listing, reading, writing, creating, renaming, moving to trash, all returning errors; open-folder dialog and recent folders; lazy tree with context menu and keyboard navigation; errors shown to the user; a file or folder path given as a launch argument is opened (native dialogs cannot be driven by `tools/drive.mjs`); delete and unsaved-changes prompts are in-app modals.
  - Done when: a real folder can be browsed and files created, renamed and deleted; Rust tests cover the file commands including failures.
- [x] feat: edit files in Monaco with tabs and safe saving
  - Do: a document model in `src/core/documents` (dirty state, encoding, line endings, BOM) with tests; tabs; open, save, save as, new untitled file; refuse binary and non-UTF-8 files with a message; prompt before closing a dirty tab, folder or window; a failed save keeps the tab dirty and says why.
  - Do: verify the editor, its workers and wasm in the BUILT app too, not only in dev: the production CSP differs.
  - Done when: several files can be edited in parallel and saved without changing line endings.
  - Check: `npx vitest run src/core/documents && npm run check`
- [x] feat: add the command palette, quick open and keyboard shortcuts
  - Do: palette and quick-pick over the command registry (extension commands join it later); `Ctrl+P` fuzzy file search respecting `.gitignore`; all shortcuts from docs/SPEC.md, also inside Monaco and also on the Ukrainian layout.
  - Done when: every listed shortcut works with `KeyboardEvent.key` values of both layouts.
  - Check: `npx vitest run src/core/keybindings && npm run check`

## feat: extension system

- [x] feat: load extension manifests and register their contributions
  - Do: parse and validate `extension.json` (format in docs/SPEC.md) from the bundled `extensions/` and the user extension folder; `%key%` with per-extension `l10n`; a registry of contributions; a broken extension reports an error and is skipped; paths in a manifest cannot leave the extension folder.
  - Done when: tests cover valid, broken and path-escaping manifests and built-in extensions are bundled into the app build.
  - Check: `npx vitest run src/core/extensions && npm run check`
- [x] feat: highlight languages and apply themes from extensions
  - Do: verify in the built app as well as dev (CSP, wasm). Shiki with `@shikijs/monaco` fed from contributed grammars and themes; file extension to language; language configuration (brackets, pairs, comments, indentation) and snippets in VS Code format; theme `colors` also drive the interface variables; language shown in the status bar. Replace the temporary palette with a built-in theme extension containing `standard-dark`.
  - Done when: a test extension with a grammar, snippets and a theme works in the running app.
  - Check: `npx vitest run src/core/highlight && npm run check`
- [x] feat: add settings
  - Do: `settings.json` in the app data folder, core fields and extension `configuration` fields, a settings tab; a damaged file is not overwritten silently. Other features save their choices here.
  - Done when: a changed setting survives a restart.
  - Check: `npx vitest run src/core/settings && npm run check`
- [x] feat: run language servers declared by extensions
  - Do: Rust spawns the server (executable from `pathSetting`, else `PATH`, `.cmd` handled, cwd is the home folder, version checked against `minVersion`) and relays framed JSON-RPC; a small LSP client in `src/core/lsp` with Monaco providers for diagnostics, hover, definition (opens other files), formatting, completion and symbols, each only when the server offers it; positions are UTF-16, test with Cyrillic text; a crashed or missing server gives a clear message and is stopped with the app.
  - Done when: client tests pass against a fake server and `python ../Udav/tools/udav.py lsp` through a wrapper shows a diagnostic in the running app.
  - Check: `npx vitest run src/core/lsp && npm run check`
- [x] feat: add the Nickel, Udav and Basil extensions
  - Do: grammars, snippets, language configurations and icons are already in `extensions/`; write the manifests with `languageServers`, `runners` (`nickel ${file}`, `udav ${file}`, `basil ${file}`), path settings, minimum versions and file icons; a test loads all three manifests; a test or scan asserts that `src/` and `src-tauri/src/` contain no language name.
  - Done when: in the running app each of the three languages is highlighted and shows diagnostics, hover and formatting with the compilers from docs/PROGRESS.md.
  - Check: `npx vitest run src/core/bundled-languages && npm run check`

## feat: themes and interface languages

- [x] feat: add the fifteen NUB themes and a theme picker
  - Do: convert the old CSS themes (see docs/SPEC.md) to VS Code theme JSON in one built-in extension with full interface and token colours; a test checks every theme defines the required keys and main text contrast of 4.5:1; picker command with live preview.
  - Done when: every theme is readable in the editor, tree, tabs, panels and terminal area; screenshots checked.
  - Check: `npx vitest run src/core/bundled-themes && npm run check`
- [x] feat: translate the interface through language pack extensions
  - Do: `localizations` contribution, built-in Ukrainian language pack, interface language picker that applies without restart where practical; also translate the manifest strings of built-in extensions; a test asserts the Ukrainian catalogue has every English key.
  - Done when: switching to Ukrainian leaves no English strings in the workbench.
  - Check: `npx vitest run src/core/bundled-locales && npm run check`

## feat: palette history and closing all tabs

- [ ] feat: show the last used command first in the command palette
  - Do: when the palette opens with an empty query, the command last run from it is first and selected, the rest keep their order; typing filters as before. Remembered across restarts; a command that no longer exists is ignored. Only the command palette, not quick open or the theme picker.
  - Done when: run a command, reopen with `Ctrl+Shift+P`, press Enter, and the same command runs, also after a restart.
  - Check: `npx vitest run src/core/palette && npm run check`
- [ ] feat: close all tabs at once
  - Do: a "Close All Tabs" command in the palette and in a tab's context menu, closing the tabs of every group, with the usual prompt for each unsaved document; cancel stops and keeps the remaining tabs. Translate it in the Ukrainian pack.
  - Done when: several clean and unsaved tabs close as described.
  - Check: `npx vitest run src/core/documents/close-all && npm run check`

## feat: workbench tools

- [ ] feat: split the editor into two groups
  - Do: `Ctrl+\`, move tabs between groups by drag and by command, the same document in both groups shares content and dirty state.
  - Done when: tests of the group model pass and the split works in the app.
  - Check: `npx vitest run src/core/groups && npm run check`
- [ ] feat: search and replace across the folder
  - Do: Rust search with `ignore` and `grep`, case, word and regex options, streamed or capped results; replace all with a preview count and confirmation; open documents are changed through their model, not overwritten on disk.
  - Done when: Rust tests cover search and replace, including CRLF and Cyrillic.
  - Check: `npx vitest run src/core/search && npm run check`
- [ ] feat: restore the last session and autosave
  - Do: restore folder, tabs, groups, cursors and panel sizes, skipping files that no longer exist; autosave with an interval setting, off by default.
  - Done when: restarting the app returns to the same state.
  - Check: `npx vitest run src/core/session && npm run check`
- [ ] feat: react to file changes made outside the editor
  - Do: watch the open folder and files with `notify`; refresh the tree; reload clean documents; ask for dirty ones; keep deleted files in their tabs.
  - Done when: each case behaves as docs/SPEC.md says.
  - Check: `npx vitest run src/core/watching && npm run check`
- [ ] feat: add a real terminal
  - Do: `portable-pty` and `xterm.js` in the bottom panel, several terminals, resize, theme colours, processes killed on close.
  - Done when: an interactive program works in it, including Cyrillic input and output.
- [ ] feat: run the current file and list problems
  - Do: run button and command only when a runner exists for the language; save first; spawn the program directly in a PTY with `${file}` as an argument; Problems tab with all diagnostics, click jumps to the place.
  - Done when: a `.udav` file with a space in its name runs from the button; the button is absent for a plain text file.
  - Check: `npx vitest run src/core/runners && npm run check`

## feat: third-party extensions

- [ ] feat: manage and install extensions
  - Do: Extensions view with built-in and user extensions, details, enable and disable; install from a folder or zip (reject path escapes), uninstall; warning that lists the programs for any extension with `main`, `languageServers` or `runners`.
  - Done when: tests cover zip path escapes and an extension can be installed, disabled and removed in the app.
  - Check: `npx vitest run src/core/install && npm run check`
- [ ] feat: run extension code in an isolated worker
  - Do: one Web Worker per extension with `main`, activation on first use, the `nub` API from docs/SPEC.md over messages, `commands` and `keybindings` contributions, `api/nub.d.ts`; an error or endless loop in an extension does not freeze the editor; no Tauri access from the worker.
  - Done when: a sample extension adds a command that edits the text and a status bar item.
  - Check: `npx vitest run src/core/extension-host && npm run check`
- [ ] docs: write the extension author guide with examples
  - Do: `docs/extensions/` in English: manifest reference, adding a language with a server, a theme, a language pack, JavaScript API; example extensions that a test loads.
  - Done when: each example installs through the Extensions view and works.
  - Check: `npx vitest run src/core/example-extensions && npm run check`

## chore: release

- [ ] fix: polish the workbench after a full usability pass
  - Do: go through every feature of docs/SPEC.md in the built app with `tools/drive.mjs`, as a user working on a real folder with many files and a large file; fix what breaks or looks unfinished; run the `impeccable` audit; note in docs/PROGRESS.md what could not be verified.
  - Done when: no known defect from the pass remains.
- [ ] docs: rewrite the README for the new editor
  - Do: English only: what it is, install, features, shortcuts, language setup, extensions, build from source. Remove Ukrainian duplicate.
  - Done when: every command in it works.
- [ ] chore: add the release workflow and package settings
  - Do: load the `ci` skill and follow it (`reg-cli add ci --release`), GUI set for Windows and Linux only, version from one manifest, `CHECK_COMMAND` is `npm run check` on one Linux runner; bundle targets nsis, deb, rpm, appimage and a portable Windows zip; artifact names as in docs/SPEC.md. Do not push.
  - Done when: the workflow parses as YAML with no placeholders and `npm run tauri build` produces the Windows installer locally.
  - Check: `node -e "require('fs').accessSync('.github/workflows/release.yml')" && npm run tauri build`
