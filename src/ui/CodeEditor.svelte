<script lang="ts">
  import { languageFor } from "../core/highlight";
  import { t } from "../core/i18n";
  import { mountEditor, setLanguage, showModel } from "./editor";
  import { workspace } from "./workspace.svelte";

  let { id }: { id: number } = $props();

  const path = $derived(workspace.documents.list.find((document) => document.id === id)?.path);

  $effect(() => showModel(id));
  // Follows "Save As", renames and extensions that load after the file.
  $effect(() => setLanguage(id, languageFor(path, workspace.languages)));
</script>

<div class="frame">
  <div {@attach (element) => mountEditor(element, t("editor.label"))}></div>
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
