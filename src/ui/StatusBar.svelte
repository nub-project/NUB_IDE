<script lang="ts">
  import { t } from "../core/i18n";
  import { baseName } from "../core/explorer";
  import IconButton from "./IconButton.svelte";
  import { layout } from "./workbench.svelte";
  import { workspace } from "./workspace.svelte";
</script>

<footer>
  <span class="folder" title={workspace.tree?.root}>
    {workspace.tree ? baseName(workspace.tree.root) : t("statusBar.noFolder")}
  </span>
  <span class="actions">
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
    gap: 2px;
  }
</style>
