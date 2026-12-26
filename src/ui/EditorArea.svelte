<script lang="ts">
  import { baseName } from "../core/explorer";
  import { t } from "../core/i18n";
  import Icon from "./Icon.svelte";
  import { commands, shortcutLabel } from "./workbench.svelte";
  import { openFolder, workspace } from "./workspace.svelte";

  const hints = ["workbench.toggleSideBar", "workbench.togglePanel"];
</script>

<main aria-label={t("editor.label")}>
  {#if workspace.file}
    <header>
      <span title={workspace.file.path}>{baseName(workspace.file.path)}</span>
      <button
        type="button"
        aria-label={t("file.close")}
        title={t("file.close")}
        onclick={() => (workspace.file = undefined)}
      >
        <Icon name="close" size={14} />
      </button>
    </header>
    <pre aria-label={t("file.label")}>{workspace.file.text}</pre>
  {:else}
    {@render welcome()}
  {/if}
</main>

{#snippet welcome()}
  <div class="welcome">
    <svg viewBox="0 0 104 120" aria-hidden="true">
      <polygon class="top" points="52,2 102,31 52,60 2,31" />
      <polygon class="left" points="2,31 52,60 52,118 2,89" />
      <polygon class="right" points="52,60 102,31 102,89 52,118" />
    </svg>
    <h1>{t("app.name")}</h1>
    <ul>
      {#each hints as hint (hint)}
        <li>
          <button type="button" onclick={() => commands.execute(hint)}>
            <span>{t(commands.get(hint).title)}</span>
            <kbd>{shortcutLabel(hint)}</kbd>
          </button>
        </li>
      {/each}
      <li>
        <button type="button" onclick={() => commands.execute("workbench.openFolder")}>
          <span>{t("command.openFolder")}</span>
        </button>
      </li>
    </ul>
    {#if workspace.recent.length}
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
  main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: auto;
    container-type: size;
    background: var(--editor-background);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 8px 0 16px;
    border-bottom: 1px solid var(--panel-border);
  }

  header span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  header button {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 22px;
    padding: 0;
  }

  pre {
    flex: 1;
    min-height: 0;
    overflow: auto;
    margin: 0;
    padding: 8px 16px;
    font-family: "Cascadia Code", monospace;
    font-size: 13px;
    tab-size: 4;
    user-select: text;
    cursor: text;
  }

  .folders,
  h2 {
    width: min(440px, 100cqw - 32px);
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
    margin: auto;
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
