<script lang="ts">
  import { t } from "../core/i18n";
  import type { PanelTab } from "../core/layout";
  import IconButton from "./IconButton.svelte";
  import { commands, layout } from "./workbench.svelte";

  let { height }: { height: number } = $props();

  const tabs: PanelTab[] = ["terminal", "problems"];
</script>

<section style:height="{height}px" aria-label={t("panel.label")}>
  <header>
    {#each tabs as tab (tab)}
      <button
        type="button"
        class="tab"
        aria-pressed={layout.panelTab === tab}
        onclick={() => commands.execute(`panel.${tab}`)}
      >
        {t(`panel.${tab}`)}
      </button>
    {/each}
    <span class="actions">
      <IconButton command="workbench.togglePanel" icon="close" />
    </span>
  </header>
  <p>{t(`${layout.panelTab}.empty`)}</p>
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

  .actions {
    margin-left: auto;
  }

  p {
    overflow: auto;
    padding: 6px 16px;
    color: var(--descriptionForeground);
  }
</style>
