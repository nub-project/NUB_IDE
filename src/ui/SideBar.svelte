<script lang="ts">
  import { baseName } from "../core/explorer";
  import { t } from "../core/i18n";
  import Explorer from "./Explorer.svelte";
  import ExtensionsView from "./ExtensionsView.svelte";
  import IconButton from "./IconButton.svelte";
  import SearchView from "./SearchView.svelte";
  import { layout } from "./workbench.svelte";
  import { workspace } from "./workspace.svelte";

  let { width }: { width: number } = $props();

  const title = $derived(
    layout.view === "explorer" && workspace.tree
      ? baseName(workspace.tree.root)
      : t(`view.${layout.view}`),
  );
</script>

<aside style:width="{width}px" aria-label={t(`view.${layout.view}`)}>
  <header>
    <h2 {title}>{title}</h2>
    {#if layout.view === "explorer"}
      {#if workspace.tree}
        <IconButton command="explorer.newFile" icon="newFile" />
        <IconButton command="explorer.newFolder" icon="newFolder" />
      {/if}
      <IconButton command="workbench.openFolder" icon="openFolder" />
    {:else if layout.view === "extensions"}
      <IconButton command="extensions.installFolder" icon="newFolder" />
      <IconButton command="extensions.installZip" icon="archive" />
    {/if}
  </header>
  {#if layout.view === "explorer"}
    <Explorer />
  {:else if layout.view === "search"}
    <SearchView />
  {:else}
    <ExtensionsView />
  {/if}
</aside>

<style>
  aside {
    display: flex;
    flex: none;
    flex-direction: column;
    overflow: hidden;
    background: var(--sideBar-background);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 2px;
    height: 36px;
    padding: 0 8px 0 16px;
  }

  h2 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 13px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
