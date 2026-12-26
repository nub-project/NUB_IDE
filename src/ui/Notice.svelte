<script lang="ts">
  import { t } from "../core/i18n";
  import { hosted } from "./extension-host.svelte";
  import Icon from "./Icon.svelte";
  import { workspace } from "./workspace.svelte";
</script>

<div class="area">
  <div class="stack" role="status">
    {#each hosted.messages as message (message.id)}
      <div class="notice">
        <span>{message.text}<small>{message.extension}</small></span>
        {@render dismiss(
          () => (hosted.messages = hosted.messages.filter(({ id }) => id !== message.id)),
        )}
      </div>
    {/each}
  </div>
  <div role="alert">
    {#if workspace.notice}
      <div class="notice error">
        <span>{workspace.notice}</span>
        {@render dismiss(() => (workspace.notice = undefined))}
      </div>
    {/if}
  </div>
</div>

{#snippet dismiss(onclick: () => void)}
  <button type="button" aria-label={t("notice.dismiss")} title={t("notice.dismiss")} {onclick}>
    <Icon name="close" size={14} />
  </button>
{/snippet}

<style>
  .area {
    position: fixed;
    right: 12px;
    bottom: 34px;
    z-index: 30;
    max-width: min(440px, calc(100vw - 24px));
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 8px;
  }

  .stack:empty {
    display: none;
  }

  small {
    display: block;
    color: var(--descriptionForeground);
  }

  .notice {
    display: flex;
    align-items: start;
    gap: 12px;
    padding: 10px 10px 10px 14px;
    border: 1px solid var(--menu-border);
    border-radius: 6px;
    background: var(--menu-background);
    box-shadow: 0 8px 24px var(--widget-shadow);
    max-height: 50vh;
    overflow-y: auto;
    overflow-wrap: anywhere;
    justify-content: space-between;
    white-space: pre-line;
    user-select: text;
  }

  .error {
    border-color: var(--errorForeground);
    background: var(--inputValidation-errorBackground);
  }

  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 20px;
    height: 20px;
  }
</style>
