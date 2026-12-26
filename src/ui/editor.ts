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
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";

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

const models = new Map<number, monaco.editor.ITextModel>();
const viewStates = new Map<number, monaco.editor.ICodeEditorViewState | null>();
let editor: monaco.editor.IStandaloneCodeEditor | undefined;
let shown: number | undefined;

export function createModel(id: number, text: string, onChange: (version: number) => void): void {
  const model = monaco.editor.createModel(text, "plaintext");
  model.onDidChangeContent(() => onChange(model.getAlternativeVersionId()));
  models.set(id, model);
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

export function focusEditor(): void {
  editor?.focus();
}

function defineTheme(): void {
  const style = getComputedStyle(document.documentElement);
  const colors = Object.fromEntries(
    Object.entries({
      "editor.background": "editor-background",
      "editor.foreground": "foreground",
      "editorCursor.foreground": "focusBorder",
      "editor.selectionBackground": "selection-background",
      "editorLineNumber.foreground": "descriptionForeground",
      "editorLineNumber.activeForeground": "foreground",
      "editorWidget.background": "menu-background",
      "editorWidget.border": "menu-border",
      "input.background": "input-background",
      focusBorder: "focusBorder",
      "menu.background": "menu-background",
      "menu.foreground": "foreground",
      "menu.selectionBackground": "list-activeSelectionBackground",
      "menu.selectionForeground": "foreground",
      "menu.border": "menu-border",
      "widget.shadow": "widget-shadow",
      "scrollbarSlider.background": "scrollbarSlider-background",
    }).map(([id, name]) => [id, style.getPropertyValue(`--${name}`).trim()]),
  );
  monaco.editor.defineTheme("nub", { base: "vs-dark", inherit: true, rules: [], colors });
}

export function mountEditor(element: HTMLElement, label: string): () => void {
  defineTheme();
  editor = monaco.editor.create(element, {
    model: null,
    ariaLabel: label,
    theme: "nub",
    automaticLayout: true,
    fixedOverflowWidgets: true,
    fontFamily: '"Cascadia Code", monospace',
    fontSize: 13,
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
