<script lang="ts">
  import { t } from "../core/i18n";

  let { url, name, label, active }: { url: string; name: string; label: string; active: boolean } =
    $props();

  let size = $state<{ width: string; height: string }>();
  let broken = $state(false);
  let picture = $state<HTMLImageElement>();
  // The share of the real size; without it the picture fits the view.
  let scale = $state<number>();

  function zoom(factor: number) {
    if (!picture || !size) return;
    const current = scale ?? picture.clientWidth / picture.naturalWidth;
    scale = Math.min(16, Math.max(0.1, current * factor));
  }

  // A pinch on a touchpad arrives as a wheel with Ctrl, in many small steps.
  function wheel(event: WheelEvent) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    zoom(Math.exp(-Math.max(-25, Math.min(25, event.deltaY)) / 100));
  }

  // By the physical key, so that any keyboard layout works.
  function keydown(event: KeyboardEvent) {
    if (!active || !event.ctrlKey || event.altKey) return;
    if ((event.target as Element).closest("input, textarea, [data-panel]")) return;
    if (event.code === "Equal" || event.code === "NumpadAdd") zoom(1.25);
    else if (event.code === "Minus" || event.code === "NumpadSubtract") zoom(0.8);
    else if (event.code === "Digit0" || event.code === "Numpad0") scale = undefined;
    else return;
    event.preventDefault();
  }

  function loaded({ naturalWidth, naturalHeight }: HTMLImageElement) {
    size = { width: String(naturalWidth), height: String(naturalHeight) };
  }
</script>

<svelte:window onkeydown={keydown} />

<figure aria-label={label}>
  {#if broken}
    <p>{t("image.broken", { name })}</p>
  {:else}
    <div class={{ zoomed: scale !== undefined }} onwheel={wheel}>
      <img
        bind:this={picture}
        src={url}
        alt={name}
        style:width={scale && size ? `${Number(size.width) * scale}px` : undefined}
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

  figcaption {
    flex: none;
    min-height: 20px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
</style>
