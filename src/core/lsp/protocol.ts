// The parts of the Language Server Protocol the editor reads, and their conversion to the shapes
// Monaco expects. Both count columns in UTF-16 units; the protocol from 0, Monaco from 1.

export interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export interface EditorPosition {
  lineNumber: number;
  column: number;
}

export interface EditorRange {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

export interface Capabilities {
  textDocumentSync?: number | { openClose?: boolean; change?: number };
  hoverProvider?: unknown;
  definitionProvider?: unknown;
  documentFormattingProvider?: unknown;
  documentSymbolProvider?: unknown;
  completionProvider?: { triggerCharacters?: string[] };
}

export interface Location {
  uri: string;
  range: Range;
}

type Markup = string | { language?: string; kind?: string; value: string };

export interface Hover {
  contents: Markup | Markup[];
  range?: Range;
}

export interface Diagnostic {
  range: Range;
  severity?: number;
  code?: string | number;
  source?: string;
  message: string;
}

export interface TextEdit {
  range: Range;
  newText: string;
}

interface CompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: Markup;
  sortText?: string;
  filterText?: string;
  insertText?: string;
  insertTextFormat?: number;
  textEdit?: { newText: string; range?: Range; replace?: Range };
}

export type CompletionResult = CompletionItem[] | { items: CompletionItem[] } | null;

interface DocumentSymbol {
  name: string;
  detail?: string;
  kind: number;
  range?: Range;
  selectionRange?: Range;
  children?: DocumentSymbol[];
  // Only in the flat form that older servers send.
  location?: Location;
}

export type SymbolResult = DocumentSymbol[] | null;

export function toFileUri(path: string): string {
  const slashed = path.replaceAll("\\", "/");
  const encoded = slashed
    .split("/")
    .map((part, index) => (index === 0 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part)))
    .join("/");
  if (slashed.startsWith("//")) return `file:${encoded}`;
  return `file://${slashed.startsWith("/") ? "" : "/"}${encoded}`;
}

export function fromFileUri(uri: string): string | undefined {
  const found = /^file:\/\/([^/?#]*)([^?#]*)/i.exec(uri);
  if (!found) return undefined;
  const [, host = "", encoded = ""] = found;
  const path = decodeURIComponent(encoded);
  if (host && host !== "localhost") return `\\\\${host}${path.replaceAll("/", "\\")}`;
  return /^\/[a-z]:/i.test(path) ? path.slice(1).replaceAll("/", "\\") : path;
}

export const toPosition = ({ lineNumber, column }: EditorPosition): Position => ({
  line: lineNumber - 1,
  character: column - 1,
});

export const toRange = ({ start, end }: Range): EditorRange => ({
  startLineNumber: start.line + 1,
  startColumn: start.character + 1,
  endLineNumber: end.line + 1,
  endColumn: end.character + 1,
});

// Error, warning, information and hint, as Monaco numbers marker severities.
const severities = [8, 4, 2, 1];

export function toMarkers(diagnostics: Diagnostic[]) {
  return diagnostics.map(({ range, severity = 1, code, source, message }) => ({
    ...toRange(range),
    severity: severities[severity - 1] ?? 8,
    code: code === undefined ? undefined : String(code),
    source,
    message,
  }));
}

function toMarkdown(markup: Markup): string {
  if (typeof markup === "string") return markup;
  if (markup.language) return `\`\`\`${markup.language}\n${markup.value}\n\`\`\``;
  if (markup.kind !== "plaintext") return markup.value;
  return markup.value.replace(/[\\`*_{}[\]<>()#+\-.!|~]/g, "\\$&").replaceAll("\n", "  \n");
}

export function toHover(hover: Hover | null) {
  if (!hover) return undefined;
  const contents = [hover.contents].flat().map(toMarkdown).filter(Boolean);
  if (!contents.length) return undefined;
  return {
    contents: contents.map((value) => ({ value })),
    range: hover.range && toRange(hover.range),
  };
}

type LocationLink = { targetUri: string; targetSelectionRange: Range };

export function toLocations(result: Location | (Location | LocationLink)[] | null) {
  return [result ?? []]
    .flat()
    .map((found) =>
      "targetUri" in found
        ? { uri: found.targetUri, range: toRange(found.targetSelectionRange) }
        : { uri: found.uri, range: toRange(found.range) },
    );
}

export const toEdits = (edits: TextEdit[] | null) =>
  (edits ?? []).map(({ range, newText }) => ({ range: toRange(range), text: newText }));

// By `CompletionItemKind` of the protocol, which starts at 1; names of Monaco's kinds.
const completionKinds = [
  "Text",
  "Method",
  "Function",
  "Constructor",
  "Field",
  "Variable",
  "Class",
  "Interface",
  "Module",
  "Property",
  "Unit",
  "Value",
  "Enum",
  "Keyword",
  "Snippet",
  "Color",
  "File",
  "Reference",
  "Folder",
  "EnumMember",
  "Constant",
  "Struct",
  "Event",
  "Operator",
  "TypeParameter",
] as const;

export function toCompletions(result: CompletionResult) {
  const items = Array.isArray(result) ? result : (result?.items ?? []);
  return items.map((item) => {
    const range = item.textEdit?.range ?? item.textEdit?.replace;
    return {
      label: item.label,
      kind: completionKinds[(item.kind ?? 1) - 1] ?? "Text",
      detail: item.detail,
      documentation:
        item.documentation === undefined ? undefined : { value: toMarkdown(item.documentation) },
      sortText: item.sortText,
      filterText: item.filterText,
      insertText: item.textEdit?.newText ?? item.insertText ?? item.label,
      snippet: item.insertTextFormat === 2,
      range: range && toRange(range),
    };
  });
}

export interface EditorSymbol {
  name: string;
  detail: string;
  // Monaco's `SymbolKind`, which is that of the protocol counted from 0.
  kind: number;
  tags: never[];
  range: EditorRange;
  selectionRange: EditorRange;
  children: EditorSymbol[];
}

export function toSymbols(result: SymbolResult): EditorSymbol[] {
  return (result ?? []).flatMap((symbol) => {
    const range = symbol.range ?? symbol.location?.range;
    if (!range) return [];
    return {
      name: symbol.name,
      detail: symbol.detail ?? "",
      kind: symbol.kind - 1,
      tags: [],
      range: toRange(range),
      selectionRange: toRange(symbol.selectionRange ?? range),
      children: toSymbols(symbol.children ?? null),
    };
  });
}
