<script lang="ts">
  import { baseName } from "../core/explorer";
  import { languageFor } from "../core/highlight";
  import { t } from "../core/i18n";
  import { hosted, runExtensionCommand } from "./extension-host.svelte";
  import IconButton from "./IconButton.svelte";
  import { layout } from "./workbench.svelte";
  import { activeDocument, workspace } from "./workspace.svelte";

  const document = $derived(activeDocument());
  const language = $derived.by(() => {
    const id = languageFor(document?.path, workspace.languages);
    return workspace.languages.find((known) => known.id === id)?.name;
  });
</script>

<footer>
  <span class="folder" title={workspace.tree?.root}>
    {workspace.tree ? baseName(workspace.tree.root) : t("statusBar.noFolder")}
  </span>
  <span class="actions">
    {#each hosted.status as item (item.folder)}
      {const title = $derived(item.tooltip ?? item.extension)}
      {#if item.command}
        <button
          type="button"
          class="item"
          {title}
          onclick={() => runExtensionCommand(item.command!)}
        >
          {item.text}
        </button>
      {:else}
        <span class="item" {title}>{item.text}</span>
      {/if}
    {/each}
    {#if document && document.image === undefined}
      <span class="language">{language ?? t("statusBar.plainText")}</span>
    {/if}
    <IconButton command="workbench.toggleSideBar" icon="sideBar" pressed={layout.sideBarVisible} />
    <IconButton command="workbench.togglePanel" icon="panel" pressed={layout.panelVisible} />
  </span>
</footer>

<style>
  footer {
    display: flex;
    flex: none;
    justify-content: space-between;
    align-items: center;
    height: 24px;
    padding: 0 6px 0 12px;
    border-top: 1px solid var(--panel-border);
    background: var(--statusBar-background);
    color: var(--statusBar-foreground);
    font-size: 12px;
    white-space: nowrap;
  }

  .folder {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .item {
    max-width: 240px;
    overflow: hidden;
    padding: 0 6px;
    border-radius: 3px;
    text-overflow: ellipsis;
  }

  button.item:hover {
    background: var(--list-hoverBackground);
  }

  .language {
    margin-right: 10px;
  }
</style>
