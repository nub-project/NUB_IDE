import { isWithin } from "../explorer";

export type Eol = "\n" | "\r\n" | "\r";

// Files are UTF-8, so the BOM is all there is to remember about the encoding.
export interface Format {
  bom: boolean;
  eol: Eol;
}

export interface Document extends Format {
  id: number;
  path: string | undefined;
  // Numbers the name of a document that has never been saved.
  untitled: number | undefined;
  version: number;
  savedVersion: number;
  /** The file as it was last read or written, which tells outside changes from our own. */
  disk?: string | undefined;
  /** The file is gone, so the tab holds the only copy of the text. */
  deleted?: boolean;
  /** The URL of a picture, which is only looked at: it has no text to edit or save. */
  image?: string | undefined;
}

// Plain records, so that the UI can make them reactive. The text lives in the editor.
export interface Documents {
  list: Document[];
  lastId: number;
}

export interface Content {
  // With "\n" line endings and without a BOM.
  text: string;
  version: number;
}

export interface DocumentFiles {
  readFile(path: string): Promise<string>;
  writeFile(path: string, contents: string): Promise<void>;
  /** Resolves to a URL that shows the picture. */
  readImage?(path: string): Promise<string>;
}

// SVG is left out: it is text that people edit.
const isImage = (path: string) => /\.(png|jpe?g|gif|webp|bmp|ico|avif)$/i.test(path);

export type CloseChoice = "save" | "discard" | "cancel";

export function decode(raw: string): Format & { text: string; mixed: boolean } {
  const bom = raw.startsWith("\uFEFF");
  const body = bom ? raw.slice(1) : raw;
  const counts = new Map<Eol, number>();
  for (const [found] of body.matchAll(/\r\n|\r|\n/g)) {
    counts.set(found as Eol, (counts.get(found as Eol) ?? 0) + 1);
  }
  const eol = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "\n";
  return { bom, eol, mixed: counts.size > 1, text: body.replace(/\r\n?/g, "\n") };
}

export function encode(text: string, { bom, eol }: Format): string {
  return (bom ? "\uFEFF" : "") + (eol === "\n" ? text : text.replaceAll("\n", eol));
}

export function isDirty(document: Document): boolean {
  return !!document.deleted || document.version !== document.savedVersion;
}

// Windows paths name the same file in any letter case and with either separator.
export function samePath(a: string, b: string): boolean {
  const key = (path: string) =>
    /^[a-z]:|^\\\\/i.test(path) ? path.toLowerCase().replaceAll("/", "\\") : path;
  return key(a) === key(b);
}

export function findByPath(documents: Documents, path: string): Document | undefined {
  return documents.list.find(
    (document) => document.path !== undefined && samePath(document.path, path),
  );
}

function add(
  documents: Documents,
  fields: Pick<Document, "path" | "untitled" | "bom" | "eol" | "disk" | "image">,
): Document {
  const id = ++documents.lastId;
  documents.list.push({ ...fields, id, version: 1, savedVersion: 1 });
  // Read back, so that the caller gets the reactive record when the list is reactive.
  return documents.list[documents.list.length - 1]!;
}

export function createUntitled(documents: Documents): Document {
  const taken = new Set(documents.list.map((document) => document.untitled));
  let untitled = 1;
  while (taken.has(untitled)) untitled++;
  return add(documents, { path: undefined, untitled, bom: false, eol: "\n" });
}

/** `opened` is set only when the file got a new document, which then needs its text. */
export async function open(
  documents: Documents,
  files: DocumentFiles,
  path: string,
): Promise<{ document: Document; opened?: { text: string; mixed: boolean } }> {
  let existing = findByPath(documents, path);
  if (!existing && files.readImage && isImage(path)) {
    const image = await files.readImage(path);
    // The same file may have been opened while this one was being read.
    existing = findByPath(documents, path);
    if (!existing) {
      const fields = { path, untitled: undefined, bom: false, eol: "\n" as const, image };
      return { document: add(documents, fields) };
    }
  }
  if (!existing) {
    const raw = await files.readFile(path);
    // The same file may have been opened while this one was being read.
    existing = findByPath(documents, path);
    if (!existing) {
      const { text, mixed, bom, eol } = decode(raw);
      const document = add(documents, { path, untitled: undefined, bom, eol, disk: raw });
      return { document, opened: { text, mixed } };
    }
  }
  return { document: existing };
}

/** Throws when the file cannot be written and leaves the document as it was. */
export async function save(
  document: Document,
  files: DocumentFiles,
  { text, version }: Content,
  path: string,
): Promise<void> {
  const contents = encode(text, document);
  await files.writeFile(path, contents);
  document.disk = contents;
  document.deleted = false;
  document.path = path;
  document.untitled = undefined;
  // Not the current version: the text may have changed while it was being written.
  document.savedVersion = version;
}

export function close(documents: Documents, id: number): void {
  const index = documents.list.findIndex((document) => document.id === id);
  if (index >= 0) documents.list.splice(index, 1);
}

export function renamePaths(documents: Documents, from: string, to: string): void {
  for (const document of documents.list) {
    if (document.path !== undefined && isWithin(document.path, from)) {
      document.path = to + document.path.slice(from.length);
    }
  }
}

/** The documents to close after `path` was deleted: unsaved ones keep their tabs. */
export function cleanWithin(documents: Documents, path: string): Document[] {
  return documents.list.filter(
    (document) =>
      document.path !== undefined && isWithin(document.path, path) && !isDirty(document),
  );
}

/** Resolves to false when something must stay open, so nothing may be closed. */
export async function confirmClose(
  closing: Document[],
  choose: (document: Document) => Promise<CloseChoice>,
  save: (document: Document) => Promise<boolean>,
): Promise<boolean> {
  for (const document of closing.filter(isDirty)) {
    const choice = await choose(document);
    if (choice === "cancel") return false;
    if (choice === "save" && (!(await save(document)) || isDirty(document))) return false;
  }
  return true;
}

/** Closes one by one and stops at the first document that has to stay open. */
export async function closeAll(
  documents: Documents,
  choose: (document: Document) => Promise<CloseChoice>,
  save: (document: Document) => Promise<boolean>,
  discard: (document: Document) => void,
): Promise<boolean> {
  for (const document of [...documents.list]) {
    if (!(await confirmClose([document], choose, save))) return false;
    discard(document);
  }
  return true;
}
