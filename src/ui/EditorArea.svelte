<script lang="ts">
  import { t } from "../core/i18n";
  import EditorGroup from "./EditorGroup.svelte";
  import { workspace } from "./workspace.svelte";

  const groups = $derived(workspace.groups.list);
</script>

<main aria-label={t("editor.label")}>
  {#each groups as group, index (group.id)}
    <EditorGroup {group} number={groups.length > 1 ? index + 1 : undefined} />
  {/each}
</main>

<style>
  main {
    display: grid;
    flex: 1;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
  }
</style>
