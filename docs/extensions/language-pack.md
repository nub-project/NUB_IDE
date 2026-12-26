# A language pack

The example [examples/deutsch](examples/deutsch) translates part of the interface into German.
Install it and choose Deutsch as the interface language in Settings.

```json
"contributes": {
  "localizations": [{ "locale": "de", "name": "Deutsch", "path": "de.json" }]
}
```

`name` is what the language list shows, so write it in that language. The file maps keys to strings:

```json
{
  "command.save": "Speichern",
  "problems.position": "Z. {line}, Sp. {column}"
}
```

- Take the keys from [en.json](../../src/core/i18n/en.json). A key that is missing is shown in
  English, so a pack can grow gradually.
- Keep the `{placeholders}` of the English string.
- When two packs translate a key into the same locale, the first loaded wins, and built-in ones come
  first.
- The `monaco.*` keys translate the editor's own menus and search box; those change after a restart.
- A pack does not translate other extensions. Each does that with its own `l10n/<locale>.json`, see
  [Translated strings](manifest.md#translated-strings).
