<script lang="ts">
  import { t } from "../core/i18n";
  import { editorFields, valueOf } from "../core/settings";
  import Icon from "./Icon.svelte";
  import { settings } from "./settings.svelte";
  import {
    closeTerminal,
    focusTerminal,
    setTerminalFontSize,
    showTerminal,
    terminals,
  } from "./terminals.svelte";
  import { commands } from "./workbench.svelte";

  const [fontSize] = editorFields;

  $effect(() => setTerminalFontSize(valueOf(fontSize, settings.stored) as number));
</script>

{#if terminals.active === undefined}
  <div class="empty">
    <p>{t("terminal.empty")}</p>
    <button type="button" onclick={() => commands.execute("terminal.new")}>
      {t("command.newTerminal")}
    </button>
  </div>
{:else}
  <div class="view">
    {#key terminals.active}
      <div class="host" {@attach (host) => showTerminal(terminals.active!, host)}></div>
    {/key}
    <ul aria-label={t("terminal.list")}>
      {#each terminals.list as { key, name } (key)}
        {const title = $derived(name ? `${name} ${key}` : `${t("panel.terminal")} ${key}`)}
        <li class={{ active: terminals.active === key }}>
          <button
            type="button"
            class="name"
            aria-pressed={terminals.active === key}
            {title}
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
  </div>
{/if}

<style>
  .view {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .host {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    background: var(--terminal-background);
  }

  .host :global(.screen) {
    height: 100%;
  }

  /* The fit addon subtracts the padding of the terminal, not that of its parents. */
  .host :global(.xterm) {
    height: 100%;
    padding: 4px 0 0 16px;
  }

  /* xterm.css paints it black, over the padding too. */
  .host :global(.xterm .xterm-viewport) {
    background: none !important;
  }

  ul {
    flex: none;
    width: min(180px, 35%);
    margin: 0;
    padding: 4px;
    overflow-y: auto;
    border-left: 1px solid var(--panel-border);
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    height: 22px;
    padding-right: 2px;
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
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 8px;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .close {
    display: grid;
    flex: none;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 3px;
  }

  .close:hover {
    background: var(--list-hoverBackground);
    color: var(--foreground);
  }

  .empty {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: flex-start;
    overflow: auto;
    padding: 6px 16px;
    color: var(--descriptionForeground);
  }

  .empty button {
    padding: 4px 12px;
    border-radius: 4px;
    background: var(--button-secondaryBackground);
    color: var(--foreground);
  }

  .empty button:hover {
    background: var(--list-inactiveSelectionBackground);
  }
</style>
