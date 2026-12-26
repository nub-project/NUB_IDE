/** A diagnostic as the editor marks it. */
export interface Problem {
  // 8 is an error, 4 a warning, 2 a piece of information, 1 a hint.
  severity: number;
  message: string;
  source?: string | undefined;
  code?: string | undefined;
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

export interface FileProblems {
  id: number;
  name: string;
  problems: Problem[];
}

/** The problems of the open documents, in their order, each document from its top. */
export function listProblems(
  documents: { id: number; name: string }[],
  found: Record<number, Problem[] | undefined>,
): FileProblems[] {
  return documents.flatMap(({ id, name }) => {
    const problems = found[id];
    if (!problems?.length) return [];
    const sorted = [...problems].sort(
      (a, b) => a.startLineNumber - b.startLineNumber || a.startColumn - b.startColumn,
    );
    return [{ id, name, problems: sorted }];
  });
}

export function severityOf({ severity }: Problem): "error" | "warning" | "info" | "hint" {
  return severity >= 8 ? "error" : severity >= 4 ? "warning" : severity >= 2 ? "info" : "hint";
}
