import { isDirty, samePath, type Document } from "../core/documents";
import { t } from "../core/i18n";
import {
  affectedDocuments,
  keep,
  outsideFolders,
  reconcile,
  refreshTree,
  reload,
  type Changes,
  type Found,
  type Verdict,
  type WatchedEditor,
} from "../core/watching";
import { backend, describeError, isNotFound } from "./backend";
import { applyEdits, content, version } from "./editor";
import { loadSettings, settings } from "./settings.svelte";
import {
  ask,
  canAsk,
  documentName,
  forgetFailedSave,
  queued,
  tell,
  warnOfMixedEndings,
  workspace,
} from "./workspace.svelte";

const editor: WatchedEditor = {
  content,
  replace(id, edit) {
    applyEdits(id, [edit]);
    return version(id);
  },
};

const read = (path: string): Promise<Found> =>
  backend.readFile(path).then(
    (raw) => ({ raw }),
    (error) => (isNotFound(error) ? "missing" : "unreadable"),
  );

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isOpen = (doc: Document) => workspace.documents.list.includes(doc);

async function reloaded(doc: Document, mixed: boolean): Promise<void> {
  if (mixed) warnOfMixedEndings(doc);
  if (settings.path !== undefined && samePath(doc.path!, settings.path)) await loadSettings();
}

// A picture that is gone stays on screen until its tab is closed.
async function refresh(doc: Document): Promise<void> {
  const image = await backend.readImage(doc.path!).catch(() => undefined);
  if (image === undefined) return;
  if (!isOpen(doc)) return URL.revokeObjectURL(image);
  URL.revokeObjectURL(doc.image!);
  doc.image = image;
}

async function check(doc: Document): Promise<Verdict> {
  const found = await read(doc.path!);
  if (!isOpen(doc)) return { kind: "same" };
  const verdict = reconcile(doc, found, editor);
  if (verdict.kind === "reloaded") await reloaded(doc, verdict.mixed);
  return verdict;
}

const asking = new Set<Document>();

/** Asks which text of a document with unsaved changes wins. */
async function resolve(doc: Document): Promise<void> {
  if (asking.has(doc)) return;
  asking.add(doc);
  try {
    do {
      while (!canAsk()) await pause(200);
      // It may have been closed, saved or changed back while waiting.
      if (!isOpen(doc) || (await queued(() => check(doc))).kind !== "conflict") return;
      // Another question may have opened meanwhile, and `ask` would then answer by itself.
    } while (!canAsk());
    const answer = await ask({
      title: t("changed.title", { name: documentName(doc) }),
      message: t("changed.message"),
      choices: [
        { id: "keep", label: t("changed.keep") },
        { id: "load", label: t("changed.load"), danger: true },
      ],
    });
    await queued(async () => {
      const found = await read(doc.path!);
      if (!isOpen(doc)) return;
      if (typeof found === "string") reconcile(doc, found, editor);
      else if (answer !== "load") keep(doc, found.raw);
      else await reloaded(doc, reload(doc, found.raw, editor));
    });
  } finally {
    forgetFailedSave(doc);
    asking.delete(doc);
  }
}

async function update(doc: Document): Promise<void> {
  if (doc.image !== undefined) return refresh(doc);
  let verdict = await check(doc);
  if (verdict.kind === "unreadable") {
    // Another program may still be writing it.
    await pause(500);
    verdict = await check(doc);
  }
  if (verdict.kind === "conflict") void resolve(doc);
  else if (verdict.kind === "unreadable" && !isDirty(doc)) {
    tell(t("changed.unreadable", { name: documentName(doc) }));
  }
}

/** Brings the open documents and the tree up to date; nothing changes what is as it was. */
export function checkFiles(changes: Changes): Promise<void> {
  return queued(async () => {
    for (const doc of affectedDocuments(workspace.documents.list, changes)) await update(doc);
    if (workspace.tree) await refreshTree(workspace.tree, backend.listDir, changes);
  });
}

let watching: Promise<void> | undefined;
let reported = false;

function failed(error: unknown): void {
  // Once: every change of the folder or the tabs would repeat it.
  if (!reported) tell(t("changed.unwatched", { reason: describeError(error) }));
  reported = true;
}

function setWatched(): Promise<void> {
  const root = workspace.tree?.root;
  const others = outsideFolders(workspace.documents.list, root);
  // Chained, so that an older set of folders never lands after a newer one.
  watching = watching!.then(() => backend.setWatched(root ?? null, others)).catch(failed);
  return watching;
}

/** For an effect: it reads the folder and the paths of the documents. */
export function syncWatched(): void {
  watching ??= backend.startWatching(async (changes) => {
    await checkFiles(changes);
    // A folder that was removed and made again has to be watched anew.
    await setWatched();
  });
  void setWatched();
}
