import { describe, expect, it } from "vitest";
import { listProblems, severityOf, type Problem } from ".";

const at = (line: number, column: number, severity = 8): Problem => ({
  severity,
  message: `${line}:${column}`,
  startLineNumber: line,
  startColumn: column,
  endLineNumber: line,
  endColumn: column + 1,
});

describe("problems", () => {
  it("lists open documents that have any, from their tops", () => {
    const documents = [
      { id: 1, name: "a" },
      { id: 2, name: "b" },
      { id: 3, name: "c" },
    ];
    const found = { 1: [at(4, 1), at(2, 7), at(2, 3)], 2: [], 9: [at(1, 1)] };
    const listed = listProblems(documents, found);
    expect(listed.map(({ name }) => name)).toEqual(["a"]);
    expect(listed[0]!.problems.map(({ message }) => message)).toEqual(["2:3", "2:7", "4:1"]);
  });

  it("names the severity of a marker", () => {
    expect([8, 4, 2, 1].map((severity) => severityOf(at(1, 1, severity)))).toEqual([
      "error",
      "warning",
      "info",
      "hint",
    ]);
  });
});
