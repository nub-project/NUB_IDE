export interface Query {
  text: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
}

/** An open document, searched as it is in the editor. */
export interface OpenFile {
  id: number;
  path: string;
  // With "\n" line endings and without a BOM.
  text: string;
  version: number;
}

/** Lines and columns start at 1. */
export interface Position {
  line: number;
  column: number;
  endColumn: number;
}

export interface Match extends Position {
  before: string;
  text: string;
  after: string;
}

export interface FileMatches {
  path: string;
  // Relative to the searched folder.
  name: string;
  matches: Match[];
}

export interface Found {
  files: FileMatches[];
  truncated: boolean;
}

export interface Edit extends Position {
  text: string;
}

export interface Replaced {
  matches: number;
  files: number;
  open: { id: number; edits: Edit[] }[];
  failed: string[];
}

export interface Replacement {
  root: string;
  query: Query;
  replacement: string;
}

export interface ReplaceIO {
  replace(request: Replacement, open: OpenFile[], write: boolean): Promise<Replaced>;
}

export interface SearchedEditor {
  openFiles(): OpenFile[];
  // Undefined once the document is closed.
  version(id: number): number | undefined;
  apply(id: number, edits: Edit[]): void;
}

/**
 * Replaces after `confirm` has seen the counts. Files are written by `io`, open documents are only
 * changed in the editor. Resolves to undefined when nothing was to be done.
 */
export async function replaceInFolder(
  io: ReplaceIO,
  editor: SearchedEditor,
  request: Replacement,
  confirm: (found: Replaced) => Promise<boolean>,
): Promise<Replaced | undefined> {
  const found = await io.replace(request, editor.openFiles(), false);
  if (!found.matches || !(await confirm(found))) return undefined;
  const open = editor.openFiles();
  const done = await io.replace(request, open, true);
  for (const { id, edits } of done.open) {
    const file = open.find((candidate) => candidate.id === id)!;
    if (editor.version(id) === file.version) {
      editor.apply(id, edits);
    } else {
      // The positions belong to a text that is gone.
      done.matches -= edits.length;
      done.files -= 1;
      done.failed.push(file.path);
    }
  }
  return done;
}

/**
 * Runs one request at a time and publishes only the outcome of the latest one. `undefined` drops
 * what is running or waiting.
 */
export function latestOnly<Request, Result>(
  run: (request: Request) => Promise<Result>,
  publish: (request: Request, outcome: PromiseSettledResult<Result>) => void,
): (request: Request | undefined) => Promise<void> {
  let wanted: { request: Request } | undefined;
  let running = false;
  return async (request) => {
    wanted = request === undefined ? undefined : { request };
    if (running) return;
    running = true;
    while (wanted) {
      const current: { request: Request } = wanted;
      const [outcome] = await Promise.allSettled([run(current.request)]);
      if (wanted !== current) continue;
      wanted = undefined;
      publish(current.request, outcome);
    }
    running = false;
  };
}
