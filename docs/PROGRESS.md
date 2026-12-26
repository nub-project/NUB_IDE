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
