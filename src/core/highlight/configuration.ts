import { isObject } from "./json";

// The values of Monaco's `IndentAction`.
const indentActions = { none: 0, indent: 1, indentOutdent: 2, outdent: 3 } as const;

type Json = Record<string, unknown>;

/** A string or `{ pattern, flags }`; throws on an invalid expression. */
function regExp(value: unknown): RegExp | undefined {
  if (typeof value === "string") return new RegExp(value);
  if (!isObject(value) || typeof value.pattern !== "string") return undefined;
  return new RegExp(value.pattern, typeof value.flags === "string" ? value.flags : undefined);
}

function regExps(source: unknown, keys: string[]): Json {
  const found = keys.map((key) => [key, regExp(Object(source)[key])] as const);
  return Object.fromEntries(found.filter(([, value]) => value));
}

// Monaco throws on anything else, which would leave every language without colours.
function checkBrackets(value: unknown): void {
  const isPair = (item: unknown) =>
    Array.isArray(item) && item.length === 2 && item.every((end) => typeof end === "string");
  if (value !== undefined && !(Array.isArray(value) && value.every(isPair))) {
    throw new Error("brackets must be pairs of strings");
  }
}

const pair = (value: unknown) =>
  Array.isArray(value) ? { open: String(value[0]), close: String(value[1]) } : (value as Json);

/** A VS Code language configuration in the shape Monaco takes. */
export function languageConfiguration(json: Json): Json {
  const { comments, brackets, colorizedBracketPairs, autoCloseBefore } = json;
  checkBrackets(brackets);
  checkBrackets(colorizedBracketPairs);
  const result: Json = { comments, brackets, colorizedBracketPairs, autoCloseBefore };
  for (const key of ["autoClosingPairs", "surroundingPairs"]) {
    const pairs = json[key];
    if (Array.isArray(pairs)) result[key] = pairs.map(pair);
  }
  result.wordPattern = regExp(json.wordPattern);
  if (json.indentationRules) {
    result.indentationRules = regExps(json.indentationRules, [
      "increaseIndentPattern",
      "decreaseIndentPattern",
      "indentNextLinePattern",
      "unIndentedLinePattern",
    ]);
  }
  if (Array.isArray(json.onEnterRules)) {
    result.onEnterRules = json.onEnterRules.map((rule: Json) => {
      const action = Object(rule.action);
      return {
        ...regExps(rule, ["beforeText", "afterText", "previousLineText"]),
        action: {
          ...action,
          indentAction: indentActions[action.indent as keyof typeof indentActions] ?? 0,
        },
      };
    });
  }
  if (isObject(json.folding)) {
    const { offSide, markers } = json.folding;
    result.folding = { offSide, markers: markers && regExps(markers, ["start", "end"]) };
  }
  return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined));
}
