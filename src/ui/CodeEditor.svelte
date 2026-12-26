<script lang="ts">
  import { untrack } from "svelte";
  import { languageFor } from "../core/highlight";
  import { mountEditor, setEditorLabel, setLanguage, showModel } from "./editor";
  import { workspace } from "./workspace.svelte";

  let { id, group, label }: { id: number; group: number; label: string } = $props();

  const path = $derived(workspace.documents.list.find((document) => document.id === id)?.path);

  $effect(() => showModel(group, id));
  $effect(() => setEditorLabel(group, label));
  // Follows "Save As", renames and extensions that load after the file.
  $effect(() => setLanguage(id, languageFor(path, workspace.languages)));
</script>

<div class="frame">
  <!-- Untracked: a new label must not build the editor again. -->
  <div
    {@attach (element) =>
      mountEditor(
        element,
        group,
        untrack(() => label),
      )}
  ></div>
</div>

<style>
  .frame {
    position: relative;
    flex: 1;
    min-height: 0;
  }

  /* Out of the flow, so that the editor's own size never stretches the workbench. */
  .frame > div {
    position: absolute;
    inset: 0;
  }
</style>
