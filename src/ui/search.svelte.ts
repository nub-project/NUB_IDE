import { t } from "../core/i18n";
import {
  latestOnly,
  replaceInFolder,
  type Found,
  type OpenFile,
  type Query,
  type Replaced,
  type Replacement,
} from "../core/search";
import { backend, describeError } from "./backend";
import { applyEdits, content, version } from "./editor";
import { ask, workspace } from "./workspace.svelte";

// Here and not in the view, which the side bar removes when another one is shown.
export const search = $state({
  query: { text: "", caseSensitive: false, wholeWord: false, regex: false } as Query,
  replacement: "",
  result: undefined as { root: string; query: Query; found: Found } | undefined,
  error: undefined as string | undefined,
  busy: false,
  replacing: false,
  done: undefined as Replaced | undefined,
});

export const searchInputId = "search-query";

export function focusSearch(): void {
  const input = document.getElementById(searchInputId) as HTMLInputElement | null;
  input?.focus();
  input?.select();
}

const isOpen = (id: number) => workspace.documents.list.some((doc) => doc.id === id);

const openFiles = (): OpenFile[] =>
  workspace.documents.list.flatMap(({ id, path, image }) =>
    path === undefined || image !== undefined ? [] : [{ id, path, ...content(id) }],
  );

function describe(error: unknown): string {
  return typeof error === "object" && error !== null && "pattern" in error
    ? t("search.badPattern", { message: String(error.pattern) })
    : describeError(error);
}

const run = latestOnly(
  ({ root, query }: { root: string; query: Query }) => backend.search(root, query, openFiles()),
  ({ root, query }, outcome) => {
    search.busy = false;
    const ok = outcome.status === "fulfilled";
    search.result = ok ? { root, query, found: outcome.value } : undefined;
    search.error = ok ? undefined : describe(outcome.reason);
  },
);

export function searchNow(root: string | undefined, query: Query): void {
  const request = root === undefined || !query.text ? undefined : { root, query };
  search.busy = !!request;
  if (!request) {
    search.result = undefined;
    search.error = undefined;
  }
  void run(request);
}

function confirmed({ matches, files }: Replaced): Promise<boolean> {
  return ask({
    title: t("search.confirmTitle"),
    message: t("search.confirmMessage", { count: String(matches), files: String(files) }),
    choices: [
      { id: "cancel", label: t("dialog.cancel") },
      { id: "replace", label: t("search.replaceAll"), danger: true },
    ],
  }).then((answer) => answer === "replace");
}

export async function replaceAll(): Promise<void> {
  const { result, replacement, replacing } = search;
  if (!result || replacing) return;
  // What the listed results were found with, even if the fields have changed since.
  const request: Replacement = { root: result.root, query: result.query, replacement };
  search.replacing = true;
  search.done = undefined;
  try {
    const editor = {
      openFiles,
      version: (id: number) => (isOpen(id) ? version(id) : undefined),
      apply: applyEdits,
    };
    const done = await replaceInFolder(backend, editor, request, confirmed);
    if (!done) return;
    search.done = done;
    if (done.failed.length) {
      workspace.notice = t("search.replaceFailed", { files: done.failed.join(", ") });
    }
    searchNow(request.root, request.query);
  } catch (error) {
    search.error = describe(error);
  } finally {
    search.replacing = false;
  }
}
