<script lang="ts" module>
  const paths = {
    explorer: "M9 3h7l4 4v10H9zM15 3v5h5M9 7H4v14h11v-4",
    search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21",
    extensions: "M4 4h7v7H4zM4 13h7v7H4zM13 13h7v7h-7zM16.5 2.5l5 5-5 5-5-5z",
    sideBar: "M3 4h18v16H3zM9 4v16",
    panel: "M3 4h18v16H3zM3 14h18",
    close: "M6 6l12 12M18 6L6 18",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    play: "M7 4.5l12 7.5-12 7.5z",
    error: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6",
    warning: "M12 4l9 16H3zM12 10v4M12 17h.01",
    info: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 11v5M12 8h.01",
    chevron: "M9 5l7 7-7 7",
    chevronDown: "M5 9l7 7 7-7",
    file: "M6 3h8l4 4v14H6zM14 3v5h4",
    folder: "M3 5h6l2 2.5h10V19H3z",
    newFile: "M13 3H6v18h6M13 3l5 5v4M13 3v5h5M17 14v7M13.5 17.5h7",
    newFolder: "M11 19H3V5h6l2 2.5h10V12M17 14v7M13.5 17.5h7",
    archive: "M4 4h16v5H4zM5 9v11h14V9M10 13h4",
    openFolder: "M3 19V5h6l2 2.5h8V11M3 19l3-8h16l-3 8z",
  };
  export type IconName = keyof typeof paths;
</script>

<script lang="ts">
  let { name, size = 20 }: { name: IconName; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  <path d={paths[name]} />
</svg>

<style>
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
</style>
