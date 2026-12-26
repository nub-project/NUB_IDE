# NUB IDE

Легкий редактор коду на Tauri 2 з невеликим ядром і розширеннями; з коробки Nickel, Udav і Basil.
Product details are in docs/SPEC.md, the plan in docs/TODO.md, discoveries in docs/PROGRESS.md,
terms in docs/GLOSSARY.md, decisions in docs/adr/.

## Commands

(Exist after the skeleton task.)

- Install: `npm ci`
- Run: `npm run tauri dev`
- Test everything: `npm run check` (svelte-check, vitest, cargo fmt, clippy, cargo test)
- Build: `npm run tauri build`
- Drive the real app: `tools/drive.mjs` (see its header)

## Layout

- `src/core/` — editor logic without UI: documents, extension registry, settings, LSP client
- `src/ui/` — Svelte components of the workbench
- `src-tauri/` — Rust: files, processes, terminal, search, watching
- `extensions/` — built-in extensions, loaded like any user extension
- `api/nub.d.ts` — public API for extension authors

## Conventions

- `main` is merged only by the user, or when the user asks. Pushing `main` publishes a release.
  Never push. Work happens on `type/description` branches cut from `dev` and merged back into `dev`.
- Commit messages are a Conventional Commit subject only: no body, no trailers, no co-author.
- The core never names a specific language or theme. If a built-in extension needs something the
  extension format cannot express, extend the format.
- `src/core/` does not import Tauri or Svelte; it receives I/O as arguments so vitest can test it.
- Every user-visible string goes through `t()` with a key in the English catalogue, and gets its
  Ukrainian translation in the language pack once that exists.
- Colours in components come only from theme variables.
- A UI task is done only after it was tried in the running app with `tools/drive.mjs`. Stop only
  the processes you started.
- For UI work load the `impeccable` skill. Product and layout decisions in docs/SPEC.md are
  settled: do not ask about them.
- Comments only for a non-obvious "why".
