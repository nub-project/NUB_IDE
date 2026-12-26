<script lang="ts">
  import { t } from "../core/i18n";
  import type { PanelTab } from "../core/layout";
  import IconButton from "./IconButton.svelte";
  import TerminalView from "./TerminalView.svelte";
  import { problemFiles } from "./problems.svelte";
  import ProblemsView from "./ProblemsView.svelte";
  import { commands, layout } from "./workbench.svelte";

  let { height }: { height: number } = $props();

  const tabs: PanelTab[] = ["terminal", "problems"];
  const count = $derived(problemFiles().reduce((sum, file) => sum + file.problems.length, 0));
</script>

<section style:height="{height}px" aria-label={t("panel.label")} data-panel>
  <header>
    {#each tabs as tab (tab)}
      <button
        type="button"
        class="tab"
        aria-pressed={layout.panelTab === tab}
        onclick={() => commands.execute(`panel.${tab}`)}
      >
        {t(`panel.${tab}`)}
        {#if tab === "problems" && count}
          <span class="count">{count}</span>
        {/if}
      </button>
    {/each}
    <span class="actions">
      {#if layout.panelTab === "terminal"}
        <IconButton command="terminal.new" icon="plus" />
        <IconButton command="terminal.newWithShell" icon="chevronDown" />
      {/if}
      <IconButton command="workbench.togglePanel" icon="close" />
    </span>
  </header>
  {#if layout.panelTab === "terminal"}
    <TerminalView />
  {:else}
    <ProblemsView />
  {/if}
</section>

<style>
  section {
    display: flex;
    flex: none;
    flex-direction: column;
    overflow: hidden;
    background: var(--panel-background);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 16px;
    height: 34px;
    padding: 0 8px 0 16px;
  }

  .tab {
    height: 100%;
    border-bottom: 2px solid transparent;
    border-top: 2px solid transparent;
    color: var(--descriptionForeground);
  }

  .tab:hover {
    color: var(--foreground);
  }

  .tab[aria-pressed="true"] {
    border-bottom-color: var(--focusBorder);
    color: var(--foreground);
  }

  .count {
    margin-left: 4px;
    padding: 0 5px;
    border-radius: 8px;
    background: var(--list-inactiveSelectionBackground);
    color: var(--foreground);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .actions {
    display: flex;
    gap: 4px;
    margin-left: auto;
  }
</style>
