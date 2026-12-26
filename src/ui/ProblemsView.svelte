<script lang="ts">
  import { t } from "../core/i18n";
  import { severityOf, type Problem } from "../core/problems";
  import Icon from "./Icon.svelte";
  import { problemFiles } from "./problems.svelte";
  import { revealSoon, showDocument } from "./workspace.svelte";

  const files = $derived(problemFiles());

  function go(id: number, problem: Problem) {
    showDocument(id);
    void revealSoon(id, problem);
  }
</script>

{#if !files.length}
  <p>{t("problems.empty")}</p>
{:else}
  <div class="list">
    {#each files as file (file.id)}
      <h2>{file.name}</h2>
      <ul>
        {#each file.problems as problem, index (index)}
          {const severity = $derived(severityOf(problem))}
          <li>
            <button type="button" onclick={() => go(file.id, problem)}>
              <span class={["severity", severity]} title={t(`problems.${severity}`)}>
                <Icon name={severity === "hint" ? "info" : severity} size={14} />
              </span>
              <span class="visually-hidden">{t(`problems.${severity}`)}:</span>
              <span class="message">{problem.message}</span>
              <span class="place">
                {t("problems.position", {
                  line: String(problem.startLineNumber),
                  column: String(problem.startColumn),
                })}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/each}
  </div>
{/if}

<style>
  p {
    overflow: auto;
    padding: 6px 16px;
    color: var(--descriptionForeground);
  }

  .list {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-bottom: 6px;
  }

  h2 {
    margin: 0;
    padding: 6px 16px 2px;
    font-size: 13px;
    font-weight: 650;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  button {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    width: 100%;
    padding: 3px 16px;
    text-align: left;
  }

  button:hover {
    background: var(--list-hoverBackground);
  }

  .severity {
    display: flex;
    flex: none;
    padding-top: 2px;
    color: var(--descriptionForeground);
  }

  .error {
    color: var(--errorForeground);
  }

  .warning {
    color: var(--editorWarning-foreground);
  }

  .message {
    min-width: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .place {
    flex: none;
    color: var(--descriptionForeground);
    font-variant-numeric: tabular-nums;
  }

  .visually-hidden {
    position: absolute;
    overflow: hidden;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }
</style>
