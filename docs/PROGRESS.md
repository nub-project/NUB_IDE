# Progress notes

Facts for later sessions that the code does not show.

## Languages on this machine

None of the compilers is in `PATH`. The sibling repositories are in `..` (read only, never change
or commit them):

- Nickel: `../Nickel/build/nickel.exe` (1.1.0). Running programs also needs clang and gcc.
- Udav: `python ../Udav/tools/udav.py` (4.1.0).
- Basil: `python ../Basil/tools/basil.py` (3.0.0); `../Basil/dist/basil.cmd` also exists, check its
  version before relying on it.

For settings that need one executable, make a `.cmd` wrapper outside the repository.

Grammars, snippets, language configurations and icons are copied into `extensions/` from
`../Nickel_VS_Code`, `../Udav_VS_Code`, `../Basil_VS_Code` (MIT, same author). Their `extension.js` shows how the server is found and
version-checked. All three servers use full-document sync; none offers completion, Nickel offers no
document symbols.

## Toolchain

- TypeScript stays on 6: `svelte-check` 4.8 supports TypeScript 7 only experimentally and needs an
  extra content mapper.
- `dangerousDisableAssetCspModification: ["style-src"]` is deliberate: otherwise Tauri may add a
  nonce or hash to `style-src`, which disables `'unsafe-inline'` and with it injected editor styles.
- `eval` through `tools/drive.mjs` may bypass the CSP; to probe the CSP, run the code inside a
  `setTimeout` callback in the page.

## Workbench

- `tools/drive.mjs` `key:` only produces US-layout events. For the Ukrainian layout, `eval` a
  `dispatchEvent(new KeyboardEvent('keydown', {key: 'и', code: 'KeyB', ctrlKey: true, bubbles: true,
  cancelable: true}))`.
- The error notice is painted under Monaco's minimap and overview ruler, which hide its right end
  while a file is open.
- The bottom panel is open at startup, so `` Ctrl+` `` in a `drive.mjs` run closes it.

## Files

- `drive.mjs` runs use the real app data folder: opening a folder adds it to
  `%APPDATA%/io.github.nikitaberezhnyj.nubide/recent.json`, so remove test entries afterwards.

## Editor

- Monaco's colour variables exist only under `.monaco-editor`: with `fixedOverflowWidgets` the context
  menu lands outside it and loses every style.
- Monaco's strings are translated by the `monaco.*` catalogue keys through `monaco-messages.json`,
  only those that can reach the screen. A newly enabled Monaco feature needs its strings added there.
  Some are read while modules load, so nothing `main.ts` imports statically may reach Monaco.
- Testing with `tools/drive.mjs`: without a `dialog` listener Playwright accepts `beforeunload`, so a
  reload looks unguarded when it is not. It force-kills the app; to test closing the window, send
  `taskkill /PID <pid>` without `/F`. Monaco reports a broken worker only as a console warning, which
  the script does not print. Native file dialogs can be answered by window messages to the app's
  `#32770` window.
- The folder picker may only navigate into the typed path on the first OK; post it a second time.

## Extensions

- Built-in extensions are Tauri resources, read from `extensions/` next to the executable (in
  `target/release` or `target/debug` for local runs), so the portable zip must carry that folder.
  Files removed from `extensions/` stay in `target/` until it is cleaned.
- The manifest check drops unknown fields. The VS Code manifests describe settings with
  `markdownDescription`: use `description` when porting them, or extend the schema.
- `drive.mjs` runs install into the real `%APPDATA%/io.github.nikitaberezhnyj.nubide/extensions/`:
  remove what a test installs, and `extensions.disabled` from `settings.json`.
- A page cannot replace `__TAURI_INTERNALS__.invoke` to fake a native dialog: answer the real one.
- The session restores the side bar view, so a click on that view's icon hides the side bar.

## Highlighting and themes

- A theme's `include` and a `tokenColors` path to a `.tmTheme` file are not supported.

## Settings

- The tab offers only the core fields that already do something; the autosave task adds its own.
  A field shows `labels` for its options (see `themeField`).
- Features save choices with `writeSetting` in `src/ui/settings.svelte.ts`; a new one must not
  assume the file is writable, since a damaged one rejects.
- `drive.mjs` runs read the real `%APPDATA%/io.github.nikitaberezhnyj.nubide/settings.json`: remove
  what a test writes there.

## Language servers

- To try one before a built-in extension declares it: a test extension in
  `target/release/extensions/`, the `.cmd` wrapper's folder prepended to `PATH` of the `drive.mjs` run.
- `drive.mjs` kills the whole process tree, which hides a leaked server: to check that servers stop,
  start the app yourself and close it with `taskkill /PID <pid>` without `/F`.
- The Udav server answers symbols and definition only once the file has parsed, and has no hover on a
  name after a dot: an empty answer there is not a client fault.
- Ctrl+hover over a definition in a file that is not open logs `Model not found` and draws no link
  underline (Monaco has no model to preview); Ctrl+click and F12 still open it.
- Completion is covered only by tests: none of the three servers offers it.

## Interface languages

- A new string needs its key in `en.json` and in `extensions/ukrainian/uk.json`; a test compares them.
- Udav snippet prefixes are Ukrainian words: typing Latin letters in a `.udav` file offers none.

## Command palette

- The last used command is history, kept in `localStorage`, not in `settings.json`. WebView2 writes it
  with a delay: a `drive.mjs` run needs `wait:10000` at its end for a fresh value to survive the kill.

## Session

- A `drive.mjs` run restores and then overwrites the real
  `%APPDATA%/io.github.nikitaberezhnyj.nubide/session.json`: move it away first and put it back.

## Terminal

- Windows PowerShell 5.1 ships PSReadLine 2.0.0, which with a Ukrainian system layout types `с` and
  `к` at its prompt for `Ctrl+C` and `Ctrl+R`. Running programs do receive both chords.
- What a `drive.mjs` run types into a terminal lands in the user's PowerShell history: run
  `Remove-Module PSReadLine` in it first.
- The example extensions in `docs/extensions/examples/` were installed in the app through the folder
  dialog. `checklist` needs its server: `npm install -g --prefix <temporary folder>
  docs/extensions/examples/checklist-server`, with that folder prepended to `PATH` of the app.
