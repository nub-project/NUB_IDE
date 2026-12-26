<script lang="ts">
  import { titleOf } from "../core/commands";
  import { baseName } from "../core/explorer";
  import { t } from "../core/i18n";
  import CodeEditor from "./CodeEditor.svelte";
  import Icon from "./Icon.svelte";
  import ImageView from "./ImageView.svelte";
  import { runFile, runnerOf } from "./run.svelte";
  import SettingsView from "./SettingsView.svelte";
  import Tabs from "./Tabs.svelte";
  import { commands, shortcutLabel } from "./workbench.svelte";
  import { documentById, documentName, openFolder, workspace } from "./workspace.svelte";
  import type { Group } from "../core/groups";

  // `number` is the position among two groups, and absent while there is one.
  let { group, number }: { group: Group; number?: number } = $props();

  const actions = [
    "workbench.showCommands",
    "workbench.quickOpen",
    "file.newUntitled",
    "file.open",
    "workbench.openFolder",
    "workbench.openSettings",
    "workbench.toggleSideBar",
    "workbench.togglePanel",
  ];

  const active = $derived(documentById(group.active));
  const runnable = $derived(!!runnerOf(active));
  const label = $derived(
    number === undefined ? t("editor.label") : t("editor.group", { number: String(number) }),
  );
</script>

<div
  class={["group", { drop: workspace.dropGroup === group.id }]}
  role="group"
  aria-label={label}
  data-group={group.id}
  onfocusin={() => (workspace.groups.focused = group.id)}
  onpointerdown={() => (workspace.groups.focused = group.id)}
>
  {#if group.active !== undefined}
    <div class="bar">
      <Tabs {group} />
      {#if runnable}
        <button
          type="button"
          class="run"
          aria-label={t("command.runFile")}
          title={t("command.runFile")}
          onclick={() => runFile(active)}
        >
          <Icon name="play" size={14} />
        </button>
      {/if}
    </div>
  {/if}
  {#if active?.image !== undefined}
    {#key active.image}
      <ImageView
        url={active.image}
        name={documentName(active)}
        {label}
        active={workspace.groups.focused === group.id}
      />
    {/key}
  {:else if active}
    <CodeEditor id={active.id} group={group.id} {label} />
  {:else if group.active === "settings"}
    <SettingsView />
  {:else}
    {@render welcome()}
  {/if}
</div>

{#snippet welcome()}
  <div class="welcome">
    <svg viewBox="0 0 104 120" aria-hidden="true">
      <polygon class="top" points="52,2 102,31 52,60 2,31" />
      <polygon class="left" points="2,31 52,60 52,118 2,89" />
      <polygon class="right" points="52,60 102,31 102,89 52,118" />
    </svg>
    <h1>{t("app.name")}</h1>
    <ul>
      {#each actions as action (action)}
        <li>
          <button type="button" onclick={() => commands.execute(action)}>
            <span>{titleOf(commands.get(action))}</span>
            <kbd>{shortcutLabel(action)}</kbd>
          </button>
        </li>
      {/each}
    </ul>
    {#if !workspace.tree && workspace.recent.length}
      <h2>{t("welcome.recent")}</h2>
      <ul class="folders">
        {#each workspace.recent as folder (folder)}
          <li>
            <button type="button" title={folder} onclick={() => openFolder(folder)}>
              <span class="recent">{baseName(folder)}</span>
              <span class="path"><bdi>{folder}</bdi></span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/snippet}

<style>
  .group {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    container-type: size;
    background: var(--editor-background);
  }

  .group + :global(.group) {
    border-left: 1px solid var(--panel-border);
  }

  .bar {
    display: flex;
    flex: none;
    align-items: center;
    background: var(--sideBar-background);
  }

  .bar > :global(.tabs) {
    flex: 1;
    min-width: 0;
  }

  .run {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 26px;
    margin: 0 6px;
    padding: 0;
    color: var(--foreground);
  }

  /* Over the editor, which would otherwise paint above the outline. */
  .drop::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 10;
    border: 2px solid var(--focusBorder);
    pointer-events: none;
  }

  .folders,
  h2 {
    width: min(440px, 100%);
  }

  h2 {
    margin: 20px 0 4px;
    padding: 0 10px;
    font-size: 13px;
    font-weight: 650;
  }

  .recent {
    flex: none;
    max-width: 60%;
    overflow: hidden;
    color: var(--foreground);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Cuts the start of a long path, which says less than its end. */
  .path {
    overflow: hidden;
    direction: rtl;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .welcome {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    margin: auto 0;
    padding: 16px;
  }

  svg {
    width: 88px;
    flex: none;
    stroke-width: 1.5;
    stroke-linejoin: round;
    fill-opacity: 0.14;
  }

  .top {
    fill: var(--editorWarning-foreground);
    stroke: var(--editorWarning-foreground);
  }

  .left {
    fill: var(--focusBorder);
    stroke: var(--focusBorder);
  }

  .right {
    fill: var(--errorForeground);
    stroke: var(--errorForeground);
  }

  h1 {
    margin: 16px 0 20px;
    font-size: 26px;
    font-weight: 700;
  }

  ul {
    width: 260px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    width: 100%;
    padding: 6px 10px;
    border-radius: 4px;
    color: var(--descriptionForeground);
  }

  button:hover {
    background: var(--list-hoverBackground);
    color: var(--foreground);
  }

  kbd {
    font-family: "Cascadia Code", monospace;
    font-size: 12px;
    color: var(--foreground);
  }

  /* A short editor keeps the shortcuts and drops the mark, then the name. */
  @container (max-height: 360px) {
    svg {
      display: none;
    }

    h1 {
      margin-top: 0;
      margin-bottom: 8px;
    }
  }

  @container (max-height: 160px) {
    h1 {
      display: none;
    }
  }
</style>
