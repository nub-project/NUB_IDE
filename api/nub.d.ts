/**
 * The API of NUB IDE extensions.
 *
 * The `main` of an extension is one plain script, not a module: it cannot import. It runs in a Web
 * Worker of its own, with the global `nub` and no access to files, processes or the network.
 *
 * It starts when one of its `contributes.commands` is first run, and has to register every one of
 * them before it returns. An extension that declares no command starts with the editor.
 *
 * A worker that stops answering, or sends messages without pause, is ended.
 */
export declare const nub: {
  commands: {
    register(command: string, run: () => void | Promise<void>): void;
  };
  window: {
    showMessage(text: string): void;
    /** Settles with nothing when the list is dismissed or another one is open. */
    showQuickPick(items: string[], options?: { placeholder?: string }): Promise<string | undefined>;
    /** Each extension has one item; `undefined` removes it. */
    setStatusBarItem(
      item:
        | {
            text: string;
            tooltip?: string;
            /** One of the extension's own commands, run on a click. */
            command?: string;
          }
        | undefined,
    ): void;
  };
  editor: {
    /** The document of the focused group as it is now. */
    getActive(): Promise<TextEditor | undefined>;
    /** Called after a successful save, once the extension has started. */
    onDidSave(listener: (document: { path: string; language: string }) => void): void;
  };
  settings: {
    /** A setting that the extension declares in `contributes.configuration`, or its default. */
    get(key: string): Promise<string | number | boolean | undefined>;
  };
};

export interface Position {
  /** Both start at 1; a column counts UTF-16 units, like a string index. */
  line: number;
  column: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export interface TextEditor {
  /** Absent for a file that was never saved. */
  readonly path: string | undefined;
  readonly language: string;
  /** With `\n` line endings, whatever the file has. */
  readonly text: string;
  readonly selection: Range;
  /**
   * Applies the edits as one undo step. Rejects when the text has changed since it was read,
   * another document is active, or the ranges overlap.
   */
  edit(edits: (Range & { text: string })[]): Promise<void>;
}
