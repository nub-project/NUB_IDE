<script lang="ts">
  import { t } from "../core/i18n";
  import { editorFields, valueOf } from "../core/settings";
  import { settings } from "./settings.svelte";
  import { setTerminalFontSize, showTerminal, terminals } from "./terminals.svelte";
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
  {#key terminals.active}
    <div class="host" {@attach (host) => showTerminal(terminals.active!, host)}></div>
  {/key}
{/if}

<style>
  .host {
    flex: 1;
    min-height: 0;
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
