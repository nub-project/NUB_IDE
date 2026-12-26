<script lang="ts">
  import { clamp, type Range } from "../core/layout";

  let {
    axis,
    label,
    size,
    range,
    onresize,
  }: {
    // "x" sizes the pane on the left, "y" the pane below.
    axis: "x" | "y";
    label: string;
    size: number;
    range: Range;
    onresize: (size: number) => void;
  } = $props();

  let start: { pointer: number; size: number } | undefined;
  let dragging = $state(false);

  const position = (event: PointerEvent) => (axis === "x" ? event.clientX : -event.clientY);
  const resize = (next: number) => onresize(clamp(next, range));

  function begin(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start = { pointer: position(event), size };
    dragging = true;
  }

  function move(event: PointerEvent) {
    if (start) resize(start.size + position(event) - start.pointer);
  }

  function end() {
    start = undefined;
    dragging = false;
  }

  function step(event: KeyboardEvent) {
    const [shrink, grow] = axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowDown", "ArrowUp"];
    if (event.key !== shrink && event.key !== grow) return;
    event.preventDefault();
    resize(size + (event.key === grow ? 16 : -16));
  }
</script>

<!-- A focusable separator is a widget in ARIA; the rule treats every separator as static. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class={["splitter", axis, { dragging }]}
  role="separator"
  tabindex="0"
  aria-label={label}
  aria-orientation={axis === "x" ? "vertical" : "horizontal"}
  aria-valuenow={size}
  aria-valuemin={range.min}
  aria-valuemax={range.max}
  onpointerdown={begin}
  onpointermove={move}
  onlostpointercapture={end}
  onkeydown={step}
></div>

<style>
  .splitter {
    position: relative;
    z-index: 1;
    flex: none;
    background: var(--panel-border);
    outline: none;
    touch-action: none;
  }

  /* ::after is the wide hit area, ::before the highlight, so hovering never shrinks the target. */
  .splitter::before,
  .splitter::after {
    content: "";
    position: absolute;
  }

  .splitter:hover::before,
  .splitter:focus-visible::before,
  .dragging::before {
    background: var(--focusBorder);
  }

  .splitter:hover::before {
    transition: background-color 120ms ease-out 150ms;
  }

  .x {
    width: 1px;
    cursor: col-resize;
  }

  .x::before {
    inset: 0 -1px;
  }

  .x::after {
    inset: 0 -3px;
  }

  .y {
    height: 1px;
    cursor: row-resize;
  }

  .y::before {
    inset: -1px 0;
  }

  .y::after {
    inset: -3px 0;
  }
</style>
