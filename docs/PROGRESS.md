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
- The window is pinned to a dark native title bar and background in `tauri.conf.json`; themes must
  switch the title bar at runtime once light ones exist.
- VS Code themes usually make `activityBar.foreground` light and leave `activityBar.activeBackground`
  out: the theme task needs an accent fallback for the active-view hexagon and a readable icon on it.

## Files

- `drive.mjs` runs use the real app data folder: opening a folder adds it to
  `%APPDATA%/io.github.nikitaberezhnyj.nubide/recent.json`, so remove test entries afterwards.

## Editor

- Monaco's colour variables exist only under `.monaco-editor`: with `fixedOverflowWidgets` the context
  menu lands outside it and loses every style.
- Monaco's own strings (context menu, find widget) are English and do not go through `t()`; the
  translation task has to feed Monaco its own messages.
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

## Highlighting and themes

- Only the first readable theme is loaded. `shikiToMonaco` defines just the themes the highlighter
  holds when it is called and patches `monaco.editor.setTheme`, so the theme picker has to load every
  theme before that call, under names of letters, digits and hyphens.
- Language icons are chosen once at load by the theme type; the theme picker has to load them again
  when the type changes (the built-in icons are the same for both, so it does not show).
- A theme's `include` and a `tokenColors` path to a `.tmTheme` file are not supported.
- To try the theme of a test extension, put it in `target/<profile>/extensions/` under a folder name
  that sorts before `themes`; a user extension's theme never comes first.

## Settings

- The tab offers only the core fields that already do something. The theme, interface language and
  autosave tasks each add their own field. `Field.options` holds bare values, so theme and language
  need display labels added, and their value passed on at startup: `loadExtensions` still gets the
  locale `"en"`.
- Features save choices with `writeSetting` in `src/ui/settings.svelte.ts`; a new one must not
  assume the file is writable, since a damaged one rejects.
- An open `settings.json` tab goes stale when the settings tab writes the file; the watching task
  should reload it like any external change.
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
