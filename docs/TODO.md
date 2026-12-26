# TODO

## chore: project skeleton

- [ ] chore: replace the old app with a Tauri 2, Svelte and TypeScript skeleton
  - Do: remove the old app completely (git history keeps it). New skeleton per docs/SPEC.md and the layout in AGENTS.md: Vite, Svelte 5, TS strict, vitest, svelte-check, prettier, a `npm run check` script that runs everything including cargo fmt, clippy and test. Own identifier, a real CSP (Monaco workers and wasm must work), app icon from `../assets/icon` (`tauri icon`), MIT LICENSE (NikitaBerezhnyj, 2026), `.gitignore`.
  - Do: `tools/drive.mjs`, a small script that starts the built or dev app with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>`, connects with `playwright-core` over CDP, takes screenshots, sends keys and clicks, and closes only what it started. Document usage in its header.
  - Done when: `npm run check` passes, `npm run tauri build -- --no-bundle` succeeds and `tools/drive.mjs` produces a screenshot of the window.
  - Check: `npm run check`

## feat: editing core

- [ ] feat: add the workbench layout and interface strings
  - Do: activity bar (Explorer, Search, Extensions), resizable and hideable side bar, editor area, resizable bottom panel, status bar; a command registry that menus, buttons and shortcuts all use; shortcuts matched by `KeyboardEvent.code`; `t()` with an English catalogue; theme variables with one temporary dark palette; Fixel and Cascadia Code bundled. Load `design-registry` and `impeccable`: conventional IDE layout, its own visual identity, not a VS Code copy. Record the look in the registry row "NUB IDE".
  - Done when: the empty workbench looks finished, panels resize and toggle with `Ctrl+B` and `` Ctrl+` `` on both English and Ukrainian layouts.
  - Check: `npm run check`
- [ ] feat: open a folder and manage files in the explorer
  - Do: Rust commands for listing, reading, writing, creating, renaming, moving to trash, all returning errors; open-folder dialog and recent folders; lazy tree with context menu and keyboard navigation; errors shown to the user.
  - Done when: a real folder can be browsed and files created, renamed and deleted; Rust tests cover the file commands including failures.
  - Check: `npm run check`
- [ ] feat: edit files in Monaco with tabs and safe saving
  - Do: a document model in `src/core/documents` (dirty state, encoding, line endings, BOM) with tests; tabs; open, save, save as, new untitled file; refuse binary and non-UTF-8 files with a message; prompt before closing a dirty tab, folder or window; a failed save keeps the tab dirty and says why.
  - Done when: several files can be edited in parallel and saved without changing line endings.
  - Check: `npx vitest run src/core/documents`

## feat: extension system

- [ ] feat: load extension manifests and register their contributions
  - Do: parse and validate `extension.json` (format in docs/SPEC.md) from the bundled `extensions/` and the user extension folder; `%key%` with per-extension `l10n`; a registry of contributions; a broken extension reports an error and is skipped; paths in a manifest cannot leave the extension folder.
  - Done when: tests cover valid, broken and path-escaping manifests and built-in extensions are bundled into the app build.
  - Check: `npx vitest run src/core/extensions`
- [ ] feat: highlight languages and apply themes from extensions
  - Do: Shiki with `@shikijs/monaco` fed from contributed grammars and themes; file extension to language; language configuration (brackets, pairs, comments, indentation) and snippets in VS Code format; theme `colors` also drive the interface variables; language shown in the status bar. Replace the temporary palette with a built-in theme extension containing `standard-dark`.
  - Done when: a test extension with a grammar, snippets and a theme works in the running app.
  - Check: `npm run check`
- [ ] feat: run language servers declared by extensions
  - Do: Rust spawns the server (executable from `pathSetting`, else `PATH`, `.cmd` handled, cwd is the home folder, version checked against `minVersion`) and relays framed JSON-RPC; a small LSP client in `src/core/lsp` with Monaco providers for diagnostics, hover, definition (opens other files), formatting, completion and symbols, each only when the server offers it; positions are UTF-16, test with Cyrillic text; a crashed or missing server gives a clear message and is stopped with the app.
  - Done when: client tests pass against a fake server and `python ../Udav/tools/udav.py lsp` through a wrapper shows a diagnostic in the running app.
  - Check: `npx vitest run src/core/lsp`
- [ ] feat: add the Nickel, Udav and Basil extensions
  - Do: copy grammars, snippets and language configurations from the `*_VS_Code` repositories, add `languageServers`, `runners` (`nickel ${file}`, `udav ${file}`, `basil ${file}`), path settings, minimum versions and file icons; a test loads all three manifests; a test or scan asserts that `src/` and `src-tauri/src/` contain no language name.
  - Done when: in the running app each of the three languages is highlighted and shows diagnostics, hover and formatting with the compilers from docs/PROGRESS.md.
  - Check: `npx vitest run src/core/extensions`

## feat: themes and interface languages

- [ ] feat: add the fifteen NUB themes and a theme picker
  - Do: convert the old CSS themes (see docs/SPEC.md) to VS Code theme JSON in one built-in extension with full interface and token colours; a test checks every theme defines the required keys and main text contrast of 4.5:1; picker command with live preview.
  - Done when: every theme is readable in the editor, tree, tabs, panels and terminal area; screenshots checked.
  - Check: `npm run check`
- [ ] feat: translate the interface through language pack extensions
  - Do: `localizations` contribution, built-in Ukrainian language pack, interface language picker that applies without restart where practical; also translate the manifest strings of built-in extensions; a test asserts the Ukrainian catalogue has every English key.
  - Done when: switching to Ukrainian leaves no English strings in the workbench.
  - Check: `npm run check`

## feat: workbench tools

- [ ] feat: add the command palette, quick open and keyboard shortcuts
  - Do: palette over the command registry and extension commands; `Ctrl+P` fuzzy file search respecting `.gitignore`; all shortcuts from docs/SPEC.md, also inside Monaco and also on the Ukrainian layout.
  - Done when: every listed shortcut works with `KeyboardEvent.key` values of both layouts.
  - Check: `npm run check`
- [ ] feat: split the editor into two groups
  - Do: `Ctrl+\`, move tabs between groups by drag and by command, the same document in both groups shares content and dirty state.
  - Done when: tests of the group model pass and the split works in the app.
  - Check: `npm run check`
- [ ] feat: search and replace across the folder
  - Do: Rust search with `ignore` and `grep`, case, word and regex options, streamed or capped results; replace all with a preview count and confirmation; open documents are changed through their model, not overwritten on disk.
  - Done when: Rust tests cover search and replace, including CRLF and Cyrillic.
  - Check: `npm run check`
- [ ] feat: add settings and restore the last session
  - Do: `settings.json` in the app data folder with a settings tab (core and extension fields); a damaged file is not overwritten silently; autosave interval; restore folder, tabs, groups, cursors and panel sizes, skipping files that no longer exist.
  - Done when: restarting the app returns to the same state.
  - Check: `npm run check`
- [ ] feat: react to file changes made outside the editor
  - Do: watch the open folder and files with `notify`; refresh the tree; reload clean documents; ask for dirty ones; keep deleted files in their tabs.
  - Done when: each case behaves as docs/SPEC.md says.
  - Check: `npm run check`
- [ ] feat: add a real terminal
  - Do: `portable-pty` and `xterm.js` in the bottom panel, several terminals, resize, theme colours, processes killed on close.
  - Done when: an interactive program works in it, including Cyrillic input and output.
  - Check: `npm run check`
- [ ] feat: run the current file and list problems
  - Do: run button and command only when a runner exists for the language; save first; spawn the program directly in a PTY with `${file}` as an argument; Problems tab with all diagnostics, click jumps to the place.
  - Done when: a `.udav` file with a space in its name runs from the button; the button is absent for a plain text file.
  - Check: `npm run check`

## feat: third-party extensions

- [ ] feat: manage and install extensions
  - Do: Extensions view with built-in and user extensions, details, enable and disable; install from a folder or zip (reject path escapes), uninstall; warning that lists the programs for any extension with `main`, `languageServers` or `runners`.
  - Done when: tests cover zip path escapes and an extension can be installed, disabled and removed in the app.
  - Check: `npm run check`
- [ ] feat: run extension code in an isolated worker
  - Do: one Web Worker per extension with `main`, activation on first use, the `nub` API from docs/SPEC.md over messages, `commands` and `keybindings` contributions, `api/nub.d.ts`; an error or endless loop in an extension does not freeze the editor; no Tauri access from the worker.
  - Done when: a sample extension adds a command that edits the text and a status bar item.
  - Check: `npm run check`
- [ ] docs: write the extension author guide with examples
  - Do: `docs/extensions/` in English: manifest reference, adding a language with a server, a theme, a language pack, JavaScript API; example extensions that a test loads.
  - Done when: each example installs through the Extensions view and works.
  - Check: `npm run check`

## chore: release

- [ ] fix: polish the workbench after a full usability pass
  - Do: go through every feature of docs/SPEC.md in the built app with `tools/drive.mjs`, as a user working on a real folder with many files and a large file; fix what breaks or looks unfinished; run the `impeccable` audit; note in docs/PROGRESS.md what could not be verified.
  - Done when: no known defect from the pass remains.
  - Check: `npm run check`
- [ ] docs: rewrite the README for the new editor
  - Do: English only: what it is, install, features, shortcuts, language setup, extensions, build from source. Remove Ukrainian duplicate.
  - Done when: every command in it works.
- [ ] chore: add the release workflow and package settings
  - Do: load the `ci` skill and follow it (`reg-cli add ci --release`), GUI set for Windows and Linux only, version from one manifest, `CHECK_COMMAND` is `npm run check` on one Linux runner; bundle targets nsis, deb, rpm, appimage and a portable Windows zip; artifact names as in docs/SPEC.md. Do not push.
  - Done when: the workflow parses as YAML with no placeholders and `npm run tauri build` produces the Windows installer locally.
  - Check: `npm run tauri build`
