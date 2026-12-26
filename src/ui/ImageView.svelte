<script lang="ts">
  import { t } from "../core/i18n";

  let { url, name, label }: { url: string; name: string; label: string } = $props();

  let size = $state<{ width: string; height: string }>();
  let broken = $state(false);

  function loaded({ naturalWidth, naturalHeight }: HTMLImageElement) {
    size = { width: String(naturalWidth), height: String(naturalHeight) };
  }
</script>

<figure aria-label={label}>
  {#if broken}
    <p>{t("image.broken", { name })}</p>
  {:else}
    <div>
      <img
        src={url}
        alt={name}
        onload={(event) => loaded(event.currentTarget as HTMLImageElement)}
        onerror={() => (broken = true)}
      />
    </div>
    <figcaption>{size ? t("image.size", size) : ""}</figcaption>
  {/if}
</figure>

<style>
  figure {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    margin: 0;
    padding: 16px;
    color: var(--descriptionForeground);
    text-align: center;
  }

  div {
    display: grid;
    flex: 1;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    min-height: 0;
  }

  /* The squares show which parts of a picture are transparent. */
  img {
    max-width: 100%;
    max-height: 100%;
    background: repeating-conic-gradient(var(--list-hoverBackground) 0 25%, transparent 0 50%) 0 0 /
      16px 16px;
  }

  p {
    margin: auto;
  }

  figcaption {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
</style>
