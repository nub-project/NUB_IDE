<script lang="ts">
  import { t } from "../core/i18n";
  import type { PanelTab } from "../core/layout";
  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";
  import { closeTerminal, focusTerminal, terminals } from "./terminals.svelte";
  import TerminalView from "./TerminalView.svelte";
  import { commands, layout } from "./workbench.svelte";

  let { height }: { height: number } = $props();

  const tabs: PanelTab[] = ["terminal", "problems"];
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
      </button>
    {/each}
    {#if layout.panelTab === "terminal"}
      <ul>
        {#each terminals.list as { key, name } (key)}
          {const title = $derived(name ? `${name} ${key}` : `${t("panel.terminal")} ${key}`)}
          <li class={{ active: terminals.active === key }}>
            <button
              type="button"
              class="name"
              aria-pressed={terminals.active === key}
              onclick={() => {
                terminals.active = key;
                focusTerminal();
              }}
            >
              {title}
            </button>
            <button
              type="button"
              class="close"
              aria-label={t("tab.close", { name: title })}
              title={t("tab.close", { name: title })}
              onclick={() => closeTerminal(key)}
            >
              <Icon name="close" size={12} />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <span class="actions">
      {#if layout.panelTab === "terminal"}
        <IconButton command="terminal.new" icon="plus" />
      {/if}
      <IconButton command="workbench.togglePanel" icon="close" />
    </span>
  </header>
  {#if layout.panelTab === "terminal"}
    <TerminalView />
  {:else}
    <p>{t("problems.empty")}</p>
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

  ul {
    display: flex;
    min-width: 0;
    margin: 0 0 0 8px;
    padding: 0;
    gap: 4px;
    overflow-x: auto;
    list-style: none;
    scrollbar-width: none;
  }

  li {
    display: flex;
    flex: none;
    align-items: center;
    height: 22px;
    padding-right: 3px;
    border-radius: 4px;
    color: var(--descriptionForeground);
  }

  li.active {
    background: var(--list-inactiveSelectionBackground);
    color: var(--foreground);
  }

  li:not(.active):hover {
    background: var(--list-hoverBackground);
  }

  .name {
    padding: 0 6px 0 8px;
    white-space: nowrap;
  }

  .close {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 3px;
  }

  .close:hover {
    background: var(--list-hoverBackground);
    color: var(--foreground);
  }

  .actions {
    display: flex;
    gap: 4px;
    margin-left: auto;
  }

  p {
    overflow: auto;
    padding: 6px 16px;
    color: var(--descriptionForeground);
  }
</style>
