/** @type {typeof import("../../../../api/nub").nub} */
const api = nub;

api.commands.register("wordTools.uppercase", async () => {
  const editor = await api.editor.getActive();
  if (!editor) return;
  const { start, end } = editor.selection;
  const lines = editor.text.split("\n").slice(start.line - 1, end.line);
  lines[lines.length - 1] = lines.at(-1).slice(0, end.column - 1);
  lines[0] = lines[0].slice(start.column - 1);
  await editor.edit([{ start, end, text: lines.join("\n").toUpperCase() }]);
});

async function count() {
  const editor = await api.editor.getActive();
  const words = editor?.text.match(/\S+/g)?.length ?? 0;
  api.window.setStatusBarItem({
    text: `Words: ${words}`,
    tooltip: "Count words again",
    command: "wordTools.count",
  });
}

api.commands.register("wordTools.count", count);
api.editor.onDidSave(count);
