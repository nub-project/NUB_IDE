<script lang="ts">
  import { t } from "../core/i18n";
  import Icon from "./Icon.svelte";

  let { url, name, label }: { url: string; name: string; label: string } = $props();

  let size = $state<{ width: string; height: string }>();
  let broken = $state(false);
  let picture = $state<HTMLImageElement>();
  // The share of the real size; without it the picture fits the view.
  let scale = $state<number>();
  // What a fitted picture is shown at, measured from the picture itself.
  let shownWidth = $state(0);

  const percent = $derived(
    Math.round((scale ?? (size ? shownWidth / Number(size.width) : 1)) * 100),
  );

  function zoom(factor: number) {
    if (!picture || !size) return;
    const current = scale ?? picture.clientWidth / picture.naturalWidth;
    scale = Math.min(16, Math.max(0.1, current * factor));
  }

  function wheel(event: WheelEvent) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.25 : 0.8);
  }

  function loaded({ naturalWidth, naturalHeight }: HTMLImageElement) {
    size = { width: String(naturalWidth), height: String(naturalHeight) };
  }
</script>

<figure aria-label={label}>
  {#if broken}
    <p>{t("image.broken", { name })}</p>
  {:else}
    <div class={{ zoomed: scale !== undefined }} onwheel={wheel}>
      <img
        bind:this={picture}
        bind:clientWidth={shownWidth}
        src={url}
        alt={name}
        style:width={scale && size ? `${Number(size.width) * scale}px` : undefined}
        onload={(event) => loaded(event.currentTarget as HTMLImageElement)}
        onerror={() => (broken = true)}
      />
    </div>
    <figcaption>
      {#if size}
        <span>{t("image.size", size)}</span>
        <button
          type="button"
          aria-label={t("image.zoomOut")}
          title={t("image.zoomOut")}
          onclick={() => zoom(0.8)}
        >
          <Icon name="minus" size={14} />
        </button>
        <button
          type="button"
          class="percent"
          title={t(scale === undefined ? "image.actualSize" : "image.fit")}
          onclick={() => (scale = scale === undefined ? 1 : undefined)}
        >
          {percent}%
        </button>
        <button
          type="button"
          aria-label={t("image.zoomIn")}
          title={t("image.zoomIn")}
          onclick={() => zoom(1.25)}
        >
          <Icon name="plus" size={14} />
        </button>
      {/if}
    </figcaption>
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

  /* Margins and not alignment, which would cut off what cannot be scrolled to. */
  .zoomed {
    display: flex;
    overflow: auto;
  }

  .zoomed img {
    flex: none;
    max-width: none;
    max-height: none;
    margin: auto;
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

  button {
    display: grid;
    place-items: center;
    min-width: 24px;
    height: 20px;
    border-radius: 3px;
  }

  button:hover {
    background: var(--list-hoverBackground);
    color: var(--foreground);
  }

  .percent {
    min-width: 48px;
  }

  figcaption span {
    margin-right: 8px;
  }

  figcaption {
    display: flex;
    flex: none;
    justify-content: center;
    align-items: center;
    gap: 4px;
    min-height: 20px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
</style>
