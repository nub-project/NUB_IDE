import { listProblems } from "../core/problems";
import { documentName, workspace } from "./workspace.svelte";

export function problemFiles() {
  const documents = workspace.documents.list.map((doc) => ({
    id: doc.id,
    name: documentName(doc),
  }));
  return listProblems(documents, workspace.problems);
}
