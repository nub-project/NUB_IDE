<script lang="ts">
  import { t } from "../core/i18n";
  import Icon from "./Icon.svelte";
  import { workspace } from "./workspace.svelte";
</script>

<div class="area" role="alert">
  {#if workspace.notice}
    <div class="notice">
      <span>{workspace.notice}</span>
      <button
        type="button"
        aria-label={t("notice.dismiss")}
        title={t("notice.dismiss")}
        onclick={() => (workspace.notice = undefined)}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  {/if}
</div>

<style>
  .area {
    position: fixed;
    right: 12px;
    bottom: 34px;
    z-index: 3;
    max-width: min(440px, calc(100vw - 24px));
  }

  .notice {
    display: flex;
    align-items: start;
    gap: 12px;
    padding: 10px 10px 10px 14px;
    border: 1px solid var(--errorForeground);
    border-radius: 6px;
    background: var(--inputValidation-errorBackground);
    box-shadow: 0 8px 24px var(--widget-shadow);
    max-height: 50vh;
    overflow-y: auto;
    overflow-wrap: anywhere;
    white-space: pre-line;
    user-select: text;
  }

  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 20px;
    height: 20px;
  }
</style>
