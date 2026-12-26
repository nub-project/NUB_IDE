const task = /^\[( |x)\] \S/;

const linesOf = (text) => text.split(/\r?\n/);

const range = (line, end) => ({
  start: { line, character: 0 },
  end: { line, character: end },
});

export function progress(text) {
  const tasks = linesOf(text).filter((line) => task.test(line));
  const done = tasks.filter((line) => line.startsWith("[x]")).length;
  return `Done ${done} of ${tasks.length}`;
}

export function diagnose(text) {
  return linesOf(text).flatMap((line, at) =>
    line.startsWith("[") && !task.test(line)
      ? [{ range: range(at, line.length), severity: 1, message: "A task is “[ ] text” or “[x] text”" }]
      : [],
  );
}

/** A section runs from its heading to the next one. */
function sections(text) {
  const lines = linesOf(text);
  const starts = lines.flatMap((line, at) => (line.startsWith("#") ? [at] : []));
  return starts.map((start, i) => {
    const end = (starts[i + 1] ?? lines.length) - 1;
    return {
      start,
      end,
      name: lines[start].replace(/^#+\s*/, "") || "#",
      text: lines.slice(start, end + 1).join("\n"),
      range: { start: { line: start, character: 0 }, end: { line: end, character: lines[end].length } },
      selectionRange: range(start, lines[start].length),
    };
  });
}

/** Returns what takes the messages of one client; `send` takes the answers. */
export function createServer(send) {
  // With full synchronisation every change brings the whole text.
  const documents = new Map();

  function update(uri, text) {
    documents.set(uri, text);
    send({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: diagnose(text) } });
  }

  const requests = {
    initialize: () => ({
      capabilities: { textDocumentSync: 1, hoverProvider: true, documentSymbolProvider: true },
    }),
    shutdown: () => null,
    "textDocument/hover": ({ textDocument, position }) => {
      const found = sections(documents.get(textDocument.uri) ?? "").find(
        ({ start }) => start === position.line,
      );
      return found ? { contents: progress(found.text) } : null;
    },
    "textDocument/documentSymbol": ({ textDocument }) =>
      sections(documents.get(textDocument.uri) ?? "").map(({ name, range, selectionRange }) => ({
        name,
        kind: 3,
        range,
        selectionRange,
      })),
  };

  const notifications = {
    "textDocument/didOpen": ({ textDocument }) => update(textDocument.uri, textDocument.text),
    "textDocument/didChange": ({ textDocument, contentChanges }) =>
      update(textDocument.uri, contentChanges.at(-1).text),
    "textDocument/didClose": ({ textDocument }) => documents.delete(textDocument.uri),
  };

  return ({ id, method, params }) => {
    if (id === undefined) return void notifications[method]?.(params);
    const answer = requests[method];
    if (answer) send({ id, result: answer(params) });
    else send({ id, error: { code: -32601, message: `${method} is not supported` } });
  };
}
