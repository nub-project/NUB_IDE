<script lang="ts">
  import { t } from "../core/i18n";
  import { layout } from "./workbench.svelte";

  let { width }: { width: number } = $props();
</script>

<aside style:width="{width}px" aria-label={t(`view.${layout.view}`)}>
  <h2>{t(`view.${layout.view}`)}</h2>
  <p>{t(`${layout.view}.empty`)}</p>
</aside>

<style>
  aside {
    display: flex;
    flex: none;
    flex-direction: column;
    overflow: hidden auto;
    background: var(--sideBar-background);
  }

  h2 {
    flex: none;
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
    font-weight: 650;
    line-height: 36px;
    white-space: nowrap;
  }

  p {
    padding: 4px 16px;
    color: var(--descriptionForeground);
  }
</style>
