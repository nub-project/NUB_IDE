<script lang="ts">
  import { titleOf } from "../core/commands";
  import Icon, { type IconName } from "./Icon.svelte";
  import { commands, commandTooltip } from "./workbench.svelte";

  let {
    command,
    icon,
    pressed,
  }: { command: string; icon: IconName; pressed?: boolean | undefined } = $props();
</script>

<button
  type="button"
  aria-label={titleOf(commands.get(command))}
  aria-pressed={pressed}
  title={commandTooltip(command)}
  onclick={() => commands.execute(command)}
>
  <Icon name={icon} size={15} />
</button>

<style>
  button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 20px;
    border-radius: 3px;
    color: var(--descriptionForeground);
  }

  button[aria-pressed="true"] {
    background: var(--list-hoverBackground);
    color: var(--foreground);
  }

  button:hover {
    background: var(--list-hoverBackground);
    color: var(--foreground);
  }
</style>
