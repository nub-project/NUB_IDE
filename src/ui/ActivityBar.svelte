<script lang="ts">
  import { t } from "../core/i18n";
  import type { ViewId } from "../core/layout";
  import Icon from "./Icon.svelte";
  import { commands, commandTooltip, layout } from "./workbench.svelte";

  const views: ViewId[] = ["explorer", "search", "extensions"];
</script>

<nav aria-label={t("activityBar.label")}>
  {#each views as view (view)}
    <button
      type="button"
      aria-label={t(`view.${view}`)}
      aria-pressed={layout.sideBarVisible && layout.view === view}
      title={commandTooltip(`view.${view}`)}
      onclick={() => commands.execute(`view.${view}`)}
    >
      <Icon name={view} />
    </button>
  {/each}
</nav>

<style>
  nav {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 52px;
    padding-top: 6px;
    background: var(--activityBar-background);
  }

  button {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 44px;
    color: var(--activityBar-inactiveForeground);
  }

  /* The outline of the isometric cube in the app icon marks the shown view. */
  button::before {
    content: "";
    position: absolute;
    inset: 1px 2px;
    clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
    transition: background-color 120ms ease-out;
  }

  button :global(svg) {
    position: relative;
  }

  button:hover {
    color: var(--foreground);
  }

  button:hover::before {
    background: var(--list-hoverBackground);
  }

  button[aria-pressed="true"] {
    color: var(--activityBar-foreground);
  }

  button[aria-pressed="true"]::before {
    background: var(--activityBar-activeBackground);
  }
</style>
