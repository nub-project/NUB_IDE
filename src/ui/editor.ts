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
import type { Edit } from "../core/search";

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
  for (const { editor } of views.values()) editor?.updateOptions(viewOptions());
  if (tabSizeChanged) models.forEach(indent);
}

const models = new Map<number, monaco.editor.ITextModel>();

// One per editor group; the editor is missing until the group has drawn it.
interface View {
  editor?: monaco.editor.IStandaloneCodeEditor;
  shown?: number;
}

const views = new Map<number, View>();
// The cursor and scroll position of every document in every group.
const viewStates = new Map<string, monaco.editor.ICodeEditorViewState | null>();

const stateKey = (group: number, id: number) => `${group}:${id}`;

function viewOf(group: number): View {
  let view = views.get(group);
  if (!view) views.set(group, (view = {}));
  return view;
}

function saveState(group: number, { editor, shown }: View): void {
  if (editor && shown !== undefined) {
    viewStates.set(stateKey(group, shown), editor.saveViewState());
  }
}

export function createModel(id: number, text: string, onChange: (version: number) => void): void {
  const model = monaco.editor.createModel(text, "plaintext");
  model.onDidChangeContent(() => onChange(model.getAlternativeVersionId()));
  models.set(id, model);
  indent(model);
  // The tab may have been drawn before its text was ready.
  for (const { editor, shown } of views.values()) if (shown === id) editor?.setModel(model);
}

export function disposeModel(id: number): void {
  for (const view of views.values()) {
    if (view.shown !== id) continue;
    view.editor?.setModel(null);
    view.shown = undefined;
  }
  models.get(id)?.dispose();
  models.delete(id);
  for (const key of viewStates.keys()) if (key.endsWith(`:${id}`)) viewStates.delete(key);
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

/** One undo step, whatever the number of edits. */
export function applyEdits(id: number, edits: (Edit & { endLine?: number })[]): void {
  const model = models.get(id)!;
  const operations = edits.map(({ line, column, endLine = line, endColumn, text }) => ({
    range: new monaco.Range(line, column, endLine, endColumn),
    text,
  }));
  model.pushStackElement();
  model.pushEditOperations([], operations, () => null);
  model.pushStackElement();
}

export function showModel(group: number, id: number): void {
  const view = viewOf(group);
  saveState(group, view);
  view.shown = id;
  if (!view.editor) return;
  view.editor.setModel(models.get(id) ?? null);
  const state = viewStates.get(stateKey(group, id));
  if (state) view.editor.restoreViewState(state);
}

export function viewState(group: number, id: number): object | undefined {
  const view = views.get(group);
  if (view?.shown === id) saveState(group, view);
  return viewStates.get(stateKey(group, id)) ?? undefined;
}

/** For a document that the group has not drawn yet. */
export function setViewState(group: number, id: number, state: object): void {
  viewStates.set(stateKey(group, id), state as monaco.editor.ICodeEditorViewState);
}

/** A group that gets a tab of another one starts where that one is. */
export function copyViewState(id: number, from: number, to: number): void {
  const source = views.get(from);
  if (source) saveState(from, source);
  const state = viewStates.get(stateKey(from, id));
  if (state) viewStates.set(stateKey(to, id), state);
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

const toPosition = ({ lineNumber, column }: monaco.Position) => ({ line: lineNumber, column });

/** The primary selection of the group, or the start of a document it has not drawn. */
export function selectionOf(group: number, id: number) {
  const { editor, shown } = viewOf(group);
  const selection = shown === id ? editor?.getSelection() : undefined;
  const origin = { line: 1, column: 1 };
  return selection
    ? {
        start: toPosition(selection.getStartPosition()),
        end: toPosition(selection.getEndPosition()),
      }
    : { start: origin, end: origin };
}

export type Target = monaco.IRange | monaco.IPosition;

export function reveal(group: number, id: number, target: Target): void {
  const { editor, shown } = viewOf(group);
  if (shown !== id || !editor) return;
  if ("lineNumber" in target) editor.setPosition(target);
  else editor.setSelection(target);
  editor.revealPositionInCenter(editor.getPosition()!);
}

export function focusEditor(group: number): void {
  views.get(group)?.editor?.focus();
}

export function setEditorTheme(name: string): void {
  monaco.editor.setTheme(name);
}

let snippets = new Map<string, Snippet[]>();

export function setSnippets(next: Map<string, Snippet[]>): void {
  snippets = next;
}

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

// `shikiToMonaco` wraps it around its highlighter, so wrapping the wrapper would ask an old one.
const { setTheme } = monaco.editor;
let configurations: monaco.IDisposable[] = [];

export function setHighlighting(found: Highlighting): void {
  setSnippets(found.snippets);
  const known = new Set(monaco.languages.getLanguages().map(({ id }) => id));
  for (const { id, name } of found.languages) {
    if (!known.has(id)) monaco.languages.register({ id, aliases: [name] });
  }
  for (const configuration of configurations) configuration.dispose();
  configurations = [...found.configurations].map(([id, configuration]) =>
    monaco.languages.setLanguageConfiguration(id, configuration),
  );
  monaco.editor.setTheme = setTheme;
  shikiToMonaco(found.highlighter, monaco as unknown as Parameters<typeof shikiToMonaco>[1]);
}

export function setLanguage(id: number, language: string): void {
  const model = models.get(id);
  if (model) monaco.editor.setModelLanguage(model, language);
}

export function setEditorLabel(group: number, label: string): void {
  views.get(group)?.editor?.updateOptions({ ariaLabel: label });
}

export function mountEditor(element: HTMLElement, group: number, label: string): () => void {
  const view = viewOf(group);
  const editor = monaco.editor.create(element, {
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
  const current = view.shown;
  view.shown = undefined;
  view.editor = editor;
  if (current !== undefined) showModel(group, current);
  return () => {
    saveState(group, view);
    editor.dispose();
    view.editor = undefined;
  };
}
