import { t, type MessageKey } from "../i18n";

export class ManifestError extends Error {
  constructor(
    readonly key: MessageKey,
    readonly params: Record<string, string>,
  ) {
    super(t(key, params));
  }
}

export function fail(key: MessageKey, params: Record<string, string>): never {
  throw new ManifestError(key, params);
}

type Check<T> = (value: unknown, at: string) => T;
type Shape = Record<string, Check<unknown>>;
type Checked<S extends Shape> = { [K in keyof S]: ReturnType<S[K]> };

const invalid = (field: string) => fail("extension.invalidField", { field });

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text: Check<string> = (value, at) =>
  typeof value === "string" && value !== "" ? value : invalid(at);

const anything: Check<unknown> = (value) => value;

const matching =
  (pattern: RegExp): Check<string> =>
  (value, at) =>
    pattern.test(text(value, at)) ? (value as string) : invalid(at);

const oneOf =
  <T extends string>(...allowed: T[]): Check<T> =>
  (value, at) =>
    allowed.includes(value as T) ? (value as T) : invalid(at);

const optional =
  <T>(check: Check<T>): Check<T | undefined> =>
  (value, at) =>
    value === undefined ? undefined : check(value, at);

const list =
  <T>(check: Check<T>): Check<T[]> =>
  (value, at) =>
    Array.isArray(value) ? value.map((item, i) => check(item, `${at}[${i}]`)) : invalid(at);

const map =
  <T>(check: Check<T>): Check<Record<string, T>> =>
  (value, at) =>
    isObject(value)
      ? Object.fromEntries(
          Object.entries(value).map(([key, item]) => [key, check(item, `${at}.${key}`)]),
        )
      : invalid(at);

const object =
  <S extends Shape>(shape: S): Check<Checked<S>> =>
  (value, at) => {
    if (!isObject(value)) return invalid(at);
    const prefix = at && `${at}.`;
    return Object.fromEntries(
      Object.entries(shape).map(([key, check]) => [key, check(value[key], prefix + key)]),
    ) as Checked<S>;
  };

// A program is looked up by name, so a manifest cannot point at a file.
const program = matching(/^(?!\.\.?$)[^\\/:]+$/);

const regularExpression: Check<string> = (value, at) => {
  try {
    new RegExp(text(value, at));
  } catch {
    return invalid(at);
  }
  return value as string;
};

/** The path relative to the extension folder, with `/` separators and no `.` or `..`. */
function relativePath(value: unknown, at: string): string {
  const path = text(value, at).replaceAll("\\", "/");
  const outside = () => fail("extension.pathOutside", { field: at });
  if (path.startsWith("/") || /^[a-z]:/i.test(path)) outside();
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") {
      if (parts.pop() === undefined) outside();
    } else if (part !== "" && part !== ".") parts.push(part);
  }
  return parts.length ? parts.join("/") : invalid(at);
}

function schema(path: Check<string>) {
  const contributes = object({
    languages: optional(
      list(
        object({
          id: text,
          aliases: optional(list(text)),
          extensions: optional(list(text)),
          filenames: optional(list(text)),
          configuration: optional(path),
          icon: optional(object({ light: path, dark: path })),
        }),
      ),
    ),
    grammars: optional(
      list(
        object({
          language: optional(text),
          scopeName: text,
          path,
          embeddedLanguages: optional(map(text)),
          injectTo: optional(list(text)),
        }),
      ),
    ),
    snippets: optional(list(object({ language: text, path }))),
    themes: optional(
      list(
        object({
          id: optional(text),
          label: text,
          uiTheme: oneOf("vs", "vs-dark", "hc-black", "hc-light"),
          path,
        }),
      ),
    ),
    configuration: optional(
      object({
        title: optional(text),
        properties: map(
          object({
            type: oneOf("string", "boolean", "number", "integer"),
            default: anything,
            description: optional(text),
            enum: optional(list(text)),
          }),
        ),
      }),
    ),
    commands: optional(
      list(object({ command: text, title: text, category: optional(text) })),
    ),
    keybindings: optional(list(object({ command: text, key: text }))),
    languageServers: optional(
      list(
        object({
          language: text,
          command: program,
          args: optional(list(text)),
          pathSetting: optional(text),
          minVersion: optional(text),
          versionPattern: optional(regularExpression),
        }),
      ),
    ),
    runners: optional(
      list(
        object({
          language: text,
          command: program,
          args: optional(list(text)),
          pathSetting: optional(text),
        }),
      ),
    ),
    localizations: optional(list(object({ locale: text, name: text, path }))),
  });
  return object({
    name: matching(/^[a-z0-9][a-z0-9._-]*$/i),
    version: text,
    displayName: optional(text),
    description: optional(text),
    icon: optional(path),
    main: optional(path),
    contributes: optional(contributes),
  });
}

export type Manifest = ReturnType<ReturnType<typeof schema>>;

export type Contributes = Required<NonNullable<Manifest["contributes"]>>;

/** `path` receives every file the manifest names and returns what to store for it. */
export function checkManifest(json: unknown, path: (relative: string) => string): Manifest {
  if (!isObject(json)) return invalid("extension.json");
  return schema((value, at) => path(relativePath(value, at)))(json, "");
}

/**
 * Replaces every string of the form `%key%` that `messages` has a translation for. Not under
 * `command` and `args`: what an extension runs must not depend on the interface language.
 */
export function localize(value: unknown, messages: Record<string, string>): unknown {
  if (typeof value === "string") {
    const key = /^%(.+)%$/.exec(value)?.[1];
    return key !== undefined && Object.hasOwn(messages, key) ? messages[key] : value;
  }
  if (Array.isArray(value)) return value.map((item) => localize(item, messages));
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === "command" || key === "args" ? item : localize(item, messages),
    ]),
  );
}
