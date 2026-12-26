import * as monaco from "monaco-editor/editor/editor.api.js";
import {
  createLanguageServers,
  toCompletions,
  fromFileUri,
  toEdits,
  toHover,
  toLocations,
  toMarkers,
  toPosition,
  toSymbols,
  type Capabilities,
  type CompletionResult,
  type Hover,
  type Location,
  type SymbolResult,
  type TextEdit,
} from "../core/lsp";
import { backend } from "./backend";
import { documentOf, modelOf, type Target } from "./editor";

export interface Workbench {
  report(message: string): void;
  /** Everything known about a document, which replaces what was known before. */
  diagnostics(id: number, problems: ReturnType<typeof toMarkers>): void;
  showDocument(id: number, target: Target | undefined): void;
  openPath(path: string, target: Target | undefined): void;
  languageOf(path: string): string;
}

export function createEditorServers(workbench: Workbench) {
  // Monaco spells a URI its own way, so the server's spelling is kept for opening the file.
  const elsewhere = new Map<string, string>();
  const previews = new WeakSet<monaco.editor.ITextModel>();

  // What is typed into a preview would never be saved.
  monaco.editor.onDidCreateEditor((editor) => {
    editor.onDidChangeModel(() => {
      const model = editor.getModel() as monaco.editor.ITextModel | null;
      editor.updateOptions({ readOnly: !!model && previews.has(model) });
    });
  });

  const servers = createLanguageServers(
    { find: backend.findProgram, start: backend.startServer },
    {
      ready,
      diagnostics(id, markers) {
        workbench.diagnostics(id, markers);
        const model = modelOf(id);
        if (model) monaco.editor.setModelMarkers(model, "lsp", markers);
      },
      report: workbench.report,
    },
  );

  monaco.editor.registerEditorOpener({
    openCodeEditor(_source, resource, target) {
      const id = documentOf(resource);
      if (id !== undefined) {
        workbench.showDocument(id, target);
        return true;
      }
      const uri = elsewhere.get(resource.toString());
      const path = uri === undefined ? undefined : fromFileUri(uri);
      if (path === undefined) return false;
      workbench.openPath(path, target);
      return true;
    },
  });

  function sessionOf(model: monaco.editor.ITextModel) {
    const id = documentOf(model.uri);
    return id === undefined ? undefined : servers.session(id);
  }

  function ask<T>(model: monaco.editor.ITextModel, method: string, params: object = {}) {
    const session = sessionOf(model);
    return session?.request<T>(method, { textDocument: { uri: session.uri }, ...params });
  }

  const at = <T>(model: monaco.editor.ITextModel, method: string, position: monaco.Position) =>
    ask<T>(model, method, { position: toPosition(position) });

  function modelUri(uri: string): monaco.Uri {
    const id = servers.documentAt(uri);
    const open = id === undefined ? undefined : modelOf(id);
    if (open) return open.uri;
    const parsed = monaco.Uri.parse(uri);
    elsewhere.set(parsed.toString(), uri);
    return parsed;
  }

  // Monaco draws the link under the pointer, and the list of several definitions, only for
  // targets it has a model of.
  async function preview(uri: monaco.Uri): Promise<void> {
    const source = elsewhere.get(uri.toString());
    const path = source === undefined ? undefined : fromFileUri(source);
    if (path === undefined) return;
    // Without a model only the preview is missing: opening the file reports what is wrong.
    const text = await backend.readFile(path).catch(() => undefined);
    if (text === undefined) return;
    const model = monaco.editor.getModel(uri);
    if (!model) previews.add(monaco.editor.createModel(text, workbench.languageOf(path), uri));
    else if (model.getValue() !== text) model.setValue(text);
  }

  function ready(language: string, capabilities: Capabilities): () => void {
    const providers: monaco.IDisposable[] = [];
    if (capabilities.hoverProvider) {
      providers.push(
        monaco.languages.registerHoverProvider(language, {
          async provideHover(model, position) {
            return toHover((await at<Hover>(model, "textDocument/hover", position)) ?? null);
          },
        }),
      );
    }
    if (capabilities.definitionProvider) {
      providers.push(
        monaco.languages.registerDefinitionProvider(language, {
          async provideDefinition(model, position) {
            const found = await at<Location[]>(model, "textDocument/definition", position);
            const locations = toLocations(found ?? null).map(({ uri, range }) => ({
              uri: modelUri(uri),
              range,
            }));
            await Promise.all(locations.map(({ uri }) => preview(uri)));
            return locations;
          },
        }),
      );
    }
    if (capabilities.documentFormattingProvider) {
      providers.push(
        monaco.languages.registerDocumentFormattingEditProvider(language, {
          async provideDocumentFormattingEdits(model, { tabSize, insertSpaces }) {
            const edits = await ask<TextEdit[]>(model, "textDocument/formatting", {
              options: { tabSize, insertSpaces },
            });
            return toEdits(edits ?? null);
          },
        }),
      );
    }
    if (capabilities.documentSymbolProvider) {
      providers.push(
        monaco.languages.registerDocumentSymbolProvider(language, {
          async provideDocumentSymbols(model) {
            const found = await ask<SymbolResult>(model, "textDocument/documentSymbol");
            return toSymbols(found ?? null);
          },
        }),
      );
    }
    if (capabilities.completionProvider) {
      providers.push(
        // "*" like the snippets: a provider of one language alone would hide them.
        monaco.languages.registerCompletionItemProvider("*", {
          triggerCharacters: capabilities.completionProvider.triggerCharacters,
          async provideCompletionItems(model, position) {
            if (model.getLanguageId() !== language) return { suggestions: [] };
            const found = await at<CompletionResult>(model, "textDocument/completion", position);
            const word = model.getWordUntilPosition(position);
            const typed = new monaco.Range(
              position.lineNumber,
              word.startColumn,
              position.lineNumber,
              position.column,
            );
            return {
              suggestions: toCompletions(found ?? null).map(({ kind, snippet, ...item }) => ({
                ...item,
                kind: monaco.languages.CompletionItemKind[kind],
                insertTextRules: snippet
                  ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
                  : undefined,
                range: item.range ?? typed,
              })),
            };
          },
        }),
      );
    }
    return () => providers.forEach((provider) => provider.dispose());
  }

  return servers;
}
