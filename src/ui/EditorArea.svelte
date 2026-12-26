<script lang="ts">
  import { t } from "../core/i18n";
  import { commands, shortcutLabel } from "./workbench.svelte";

  const hints = ["workbench.toggleSideBar", "workbench.togglePanel"];
</script>

<main aria-label={t("editor.label")}>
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
    </ul>
  </div>
</main>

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
