// The package entry would also bundle every language it knows and their workers.
import "monaco-editor/editor/browser/coreCommands.js";
import "monaco-editor/editor/contrib/caretOperations/browser/caretOperations.js";
import "monaco-editor/editor/contrib/dropOrPasteInto/browser/copyPasteContribution.js";
import "monaco-editor/editor/contrib/find/browser/findController.js";
import "monaco-editor/editor/contrib/gotoSymbol/browser/goToCommands.js";
import "monaco-editor/editor/contrib/gotoError/browser/markerSelectionStatus.js";
import "monaco-editor/editor/contrib/semanticTokens/browser/documentSemanticTokens.js";
import "monaco-editor/editor/contrib/suggest/browser/suggestController.js";
import "monaco-editor/editor/common/standaloneStrings.js";
import * as monaco from "monaco-editor/editor/editor.api.js";
import { shikiToMonaco } from "@shikijs/monaco";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";
import type { Highlighting, Snippet } from "../core/highlight";

// Left out: Monaco's own command palette and help, theme switch, diff editor and dev tools.
import.meta.glob(
  [
    "/node_modules/monaco-editor/esm/vs/features/*/register.js",
    "!**/{quickCommand,quickHelp,toggleHighContrast,diffEditor,diffEditorBreadcrumbs}/*",
    "!**/{inspectTokens,iPadShowKeyboard,gpu}/*",
  ],
  { eager: true },
);

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
// Monaco starts light; this holds until the theme of an extension has loaded.
monaco.editor.setTheme("vs-dark");

export interface EditorOptions {
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
}

// Kept here: the editor is not mounted while the settings tab is shown.
let options: EditorOptions;

const viewOptions = () => ({
  fontSize: options.fontSize,
  wordWrap: options.wordWrap ? ("on" as const) : ("off" as const),
  minimap: { enabled: options.minimap },
});

// The indentation a file already has wins over the configured tab size.
const indent = (model: monaco.editor.ITextModel) => model.detectIndentation(true, options.tabSize);

export function setEditorOptions(next: EditorOptions): void {
  const tabSizeChanged = next.tabSize !== options?.tabSize;
  options = next;
  editor?.updateOptions(viewOptions());
  if (tabSizeChanged) models.forEach(indent);
}

const models = new Map<number, monaco.editor.ITextModel>();
const viewStates = new Map<number, monaco.editor.ICodeEditorViewState | null>();
let editor: monaco.editor.IStandaloneCodeEditor | undefined;
let shown: number | undefined;

export function createModel(id: number, text: string, onChange: (version: number) => void): void {
  const model = monaco.editor.createModel(text, "plaintext");
  model.onDidChangeContent(() => onChange(model.getAlternativeVersionId()));
  models.set(id, model);
  indent(model);
  // The tab may have been drawn before its text was ready.
  if (shown === id) editor?.setModel(model);
}

export function disposeModel(id: number): void {
  if (shown === id) {
    editor?.setModel(null);
    shown = undefined;
  }
  models.get(id)?.dispose();
  models.delete(id);
  viewStates.delete(id);
}

// The version comes from the model, so that it matches the text taken with it.
export function content(id: number): { text: string; version: number } {
  const model = models.get(id)!;
  return {
    text: model.getValue(monaco.editor.EndOfLinePreference.LF),
    version: model.getAlternativeVersionId(),
  };
}

export function version(id: number): number {
  return models.get(id)!.getAlternativeVersionId();
}

export function showModel(id: number): void {
  if (shown !== undefined && editor) viewStates.set(shown, editor.saveViewState());
  shown = id;
  if (!editor) return;
  editor.setModel(models.get(id) ?? null);
  const state = viewStates.get(id);
  if (state) editor.restoreViewState(state);
}

export const modelOf = (id: number) => models.get(id);

/** For a language server: unlike `version`, this one grows on undo too. */
export function snapshot(id: number): { text: string; version: number } | undefined {
  const model = models.get(id);
  return (
    model && {
      text: model.getValue(monaco.editor.EndOfLinePreference.LF),
      version: model.getVersionId(),
    }
  );
}

export function documentOf(uri: monaco.Uri): number | undefined {
  const wanted = uri.toString();
  return [...models].find(([, model]) => model.uri.toString() === wanted)?.[0];
}

export type Target = monaco.IRange | monaco.IPosition;

export function reveal(id: number, target: Target): void {
  if (shown !== id || !editor) return;
  if ("lineNumber" in target) editor.setPosition(target);
  else editor.setSelection(target);
  editor.revealPositionInCenter(editor.getPosition()!);
}

export function focusEditor(): void {
  editor?.focus();
}

export function setEditorTheme(name: string): void {
  monaco.editor.setTheme(name);
}

let snippets = new Map<string, Snippet[]>();

export function setSnippets(next: Map<string, Snippet[]>): void {
  snippets = next;
}

export function setHighlighting(found: Highlighting): void {
  setSnippets(found.snippets);
  for (const { id, name } of found.languages) monaco.languages.register({ id, aliases: [name] });
  for (const [id, configuration] of found.configurations) {
    monaco.languages.setLanguageConfiguration(id, configuration);
  }
  shikiToMonaco(found.highlighter, monaco as unknown as Parameters<typeof shikiToMonaco>[1]);
  // For every language: a provider of one language alone would hide the words of the file.
  monaco.languages.registerCompletionItemProvider("*", {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = new monaco.Range(
        position.lineNumber,
        word.startColumn,
        position.lineNumber,
        position.column,
      );
      const suggestions = (snippets.get(model.getLanguageId()) ?? []).map((snippet) => ({
        label: snippet.prefix,
        detail: snippet.description,
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertText: snippet.body,
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range,
      }));
      return { suggestions };
    },
  });
}

export function setLanguage(id: number, language: string): void {
  const model = models.get(id);
  if (model) monaco.editor.setModelLanguage(model, language);
}

export function mountEditor(element: HTMLElement, label: string): () => void {
  editor = monaco.editor.create(element, {
    model: null,
    ariaLabel: label,
    automaticLayout: true,
    fontFamily: '"Cascadia Code", monospace',
    ...viewOptions(),
    // The standalone default ignores the indentation rules of a language.
    autoIndent: "full",
    // The default asks to remove U+2028 and U+2029, which would change the file.
    unusualLineTerminators: "off",
  });
  // Monaco measures characters once, which may happen before the font has arrived.
  void document.fonts.load('13px "Cascadia Code"').then(() => monaco.editor.remeasureFonts());
  const current = shown;
  shown = undefined;
  if (current !== undefined) showModel(current);
  return () => {
    if (shown !== undefined) viewStates.set(shown, editor!.saveViewState());
    editor!.dispose();
    editor = undefined;
  };
}
