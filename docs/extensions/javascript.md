# JavaScript API

The example [examples/word-tools](examples/word-tools) adds two commands. Install it, select text and
press `Ctrl+Alt+U`, or run **Word Tools: Count Words** from the command palette. After that the count
follows every save.

## `main`

```json
"main": "main.js",
"contributes": {
  "commands": [{ "command": "wordTools.count", "title": "Count Words", "category": "Word Tools" }]
}
```

`main` is one plain script, not a module: it cannot import. Bundle your dependencies into it. It runs
in a Web Worker of its own with the global `nub`, and has no access to files, processes, the network
or other workers.

- It starts when one of its commands is first run, and has to register all of them before it
  returns. So `onDidSave` is not called before that first
  command.
- There is no top-level `await`: a script that has one does not start. Call what returns a promise
  inside an `async` function, as below.
- An extension that declares no command starts with the editor.
- A worker that stops answering, or sends messages without pause, is ended.

The types are in [api/nub.d.ts](../../api/nub.d.ts).

## Commands

```js
nub.commands.register("example.hello", () => {
  nub.window.showMessage("Hello");
});
```

The id must be declared in `contributes.commands`, or nothing can run it.

## The editor

```js
nub.commands.register("example.replace", async () => {
  const editor = await nub.editor.getActive();
  if (!editor) return;
  const { path, language, text, selection } = editor;
  await editor.edit([{ start: selection.start, end: selection.end, text: "new" }]);
});

nub.editor.onDidSave(({ path, language }) => {});
```

`editor` is a snapshot. `text` has `\n` line endings, and `path` is `undefined` for a file that was
never saved. Lines and columns start at 1, and a column counts UTF-16 units, like a string index.
The edits of one call are one undo step. The call is rejected when the text has changed since it was
read, another document is active, or ranges overlap; read the editor again and retry.

## Lists, messages and the status bar

```js
nub.commands.register("example.pick", async () => {
  const picked = await nub.window.showQuickPick(["One", "Two"], { placeholder: "Which?" });
  // `undefined` when the list was dismissed
  if (picked) nub.window.showMessage(`You chose ${picked}`);
});

nub.window.setStatusBarItem({ text: "Ready", tooltip: "Say hello", command: "example.hello" });
nub.window.setStatusBarItem(undefined);
```

An extension has one status bar item. Its `command` must be one of the extension's own.

## Settings

Declare a setting in `contributes.configuration` and read it:

```js
nub.commands.register("example.greet", async () => {
  nub.window.showMessage(await nub.settings.get("example.greeting"));
});
```

The result is the user's value or the default. Other settings cannot be read.
