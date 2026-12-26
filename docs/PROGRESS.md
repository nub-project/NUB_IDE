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
- The read-only `<pre>` in `EditorArea.svelte` is a stopgap until Monaco and tabs replace it.
- Nothing can be unsaved yet: the editing task has to add the unsaved-changes prompt, using the
  same modal as the delete confirmation (`ask` in `workspace.svelte.ts`).
