<script lang="ts">
  import { titleOf } from "../core/commands";
  import { commands, shortcutLabel } from "./workbench.svelte";
  import { t } from "../core/i18n";

  let {
    x,
    y,
    items,
    onclose,
  }: { x: number; y: number; items: { command: string; key?: string }[]; onclose: () => void } =
    $props();

  function place(menu: HTMLElement) {
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - width - 4))}px`;
    menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - height - 4))}px`;
    menu.querySelector("button")?.focus();
  }

  function run(command: string) {
    onclose();
    commands.execute(command);
  }

  function keydown(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    event.stopPropagation();
    const buttons = [...event.currentTarget.querySelectorAll("button")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1 + buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };
    const target = next[event.key];
    if (target !== undefined) {
      event.preventDefault();
      buttons[target % buttons.length]?.focus();
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      onclose();
    }
  }
</script>

<svelte:window onblur={onclose} onresize={onclose} />

<div
  class="backdrop"
  role="presentation"
  onpointerdown={onclose}
  oncontextmenu={(event) => {
    event.preventDefault();
    onclose();
  }}
></div>
<div
  class="menu"
  role="menu"
  tabindex="-1"
  {@attach place}
  onkeydown={keydown}
  oncontextmenu={(event) => event.preventDefault()}
>
  {#each items as { command, key } (command)}
    <button type="button" role="menuitem" onclick={() => run(command)}>
      <span>{titleOf(commands.get(command))}</span>
      <kbd>{key ?? shortcutLabel(command) ?? ""}</kbd>
    </button>
  {/each}
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
  }

  .menu {
    position: fixed;
    z-index: 20;
    min-width: 200px;
    padding: 4px;
    border: 1px solid var(--menu-border);
    border-radius: 6px;
    background: var(--menu-background);
    box-shadow: 0 8px 24px var(--widget-shadow);
  }

  button {
    display: flex;
    justify-content: space-between;
    gap: 24px;
    width: 100%;
    padding: 4px 10px;
    border-radius: 3px;
    text-align: left;
  }

  button:hover,
  button:focus {
    background: var(--list-activeSelectionBackground);
    outline: none;
  }

  kbd {
    color: var(--descriptionForeground);
    font-family: inherit;
    font-size: 12px;
  }
</style>
