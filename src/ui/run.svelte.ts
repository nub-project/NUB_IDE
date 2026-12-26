import { baseName, parentPath } from "../core/explorer";
import { languageFor } from "../core/highlight";
import { prepareRun, runnerFor, type RunnerSpec } from "../core/runners";
import type { Document } from "../core/documents";
import { backend, describeError } from "./backend";
import { settings } from "./settings.svelte";
import { newTerminal } from "./terminals.svelte";
import { layout } from "./workbench.svelte";
import { saveDocument, tell, workspace } from "./workspace.svelte";

export function runnerOf(doc: Document | undefined): RunnerSpec | undefined {
  if (!doc) return undefined;
  const runners = workspace.extensions?.contributions.runners ?? [];
  return runnerFor(runners, languageFor(doc.path, workspace.languages));
}

export async function runFile(doc: Document | undefined): Promise<void> {
  const runner = runnerOf(doc);
  // A file that could not be saved would run as it was before.
  if (!doc || !runner || !(await saveDocument(doc))) return;
  const file = doc.path!;
  try {
    const program = await prepareRun(backend.findProgram, runner, file, settings.stored);
    if ("problem" in program) return tell(program.problem);
    // The program starts only once its terminal is on screen.
    layout.panelTab = "terminal";
    layout.panelVisible = true;
    newTerminal({
      ...program,
      file,
      cwd: workspace.tree?.root ?? parentPath(file),
      name: baseName(file),
    });
  } catch (error) {
    tell(describeError(error));
  }
}
