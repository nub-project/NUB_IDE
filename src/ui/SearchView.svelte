<script lang="ts">
  import { untrack } from "svelte";
  import { baseName } from "../core/explorer";
  import { t } from "../core/i18n";
  import type { FileMatches, Match } from "../core/search";
  import { focusSearch, replaceAll, search, searchInputId, searchNow } from "./search.svelte";
  import { openAt, workspace } from "./workspace.svelte";

  const toggles = [
    { key: "caseSensitive", mark: "Aa", title: "search.matchCase" },
    { key: "wholeWord", mark: "ab", title: "search.wholeWord" },
    { key: "regex", mark: ".*", title: "search.regex" },
  ] as const;

  const root = $derived(workspace.tree?.root);
  const result = $derived(search.result?.root === root ? search.result : undefined);
  const files = $derived(result?.found.files ?? []);
  const count = $derived(files.reduce((sum, file) => sum + file.matches.length, 0));

  // Replacing cannot be undone on disk, so it waits for the results of what is typed now.
  const current = $derived(JSON.stringify(result?.query) === JSON.stringify(search.query));

  // Waits for a pause in typing. Also runs on return to the view, which refreshes the results.
  $effect(() => {
    const folder = root;
    const query = { ...search.query };
    search.done = undefined;
    const timer = setTimeout(() => untrack(() => searchNow(folder, query)), 250);
    return () => clearTimeout(timer);
  });

  function enter(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    searchNow(root, { ...search.query });
  }

  function open(file: FileMatches, { line, column, endColumn }: Match) {
    void openAt(file.path, {
      startLineNumber: line,
      startColumn: column,
      endLineNumber: line,
      endColumn,
    });
  }

  const folderOf = (name: string) => name.slice(0, -baseName(name).length - 1);

  function arrows(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const rows = [...event.currentTarget.querySelectorAll("button")];
    rows[rows.indexOf(document.activeElement as HTMLButtonElement) + step]?.focus();
  }

  function show() {
    requestAnimationFrame(focusSearch);
  }
</script>

{#if root === undefined}
  <p class="message">{t("search.empty")}</p>
{:else}
  <div class="form">
    <div class="field">
      <input
        {@attach show}
        id={searchInputId}
        bind:value={search.query.text}
        onkeydown={enter}
        placeholder={t("search.query")}
        aria-label={t("search.query")}
        aria-invalid={!!search.error}
        spellcheck="false"
        autocomplete="off"
      />
      {#each toggles as { key, mark, title } (key)}
        <button
          type="button"
          class={["toggle", key]}
          aria-pressed={search.query[key]}
          aria-label={t(title)}
          title={t(title)}
          onclick={() => (search.query[key] = !search.query[key])}
        >
          {mark}
        </button>
      {/each}
    </div>
    <div class="replace">
      <div class="field">
        <input
          bind:value={search.replacement}
          placeholder={t("search.replacement")}
          aria-label={t("search.replacement")}
          spellcheck="false"
          autocomplete="off"
        />
      </div>
      <button
        type="button"
        class="all"
        disabled={!count || !current || search.busy || search.replacing}
        onclick={() => void replaceAll()}
      >
        {t("search.replaceAll")}
      </button>
    </div>
  </div>

  <div class="status" role="status">
    {#if search.error}
      <p class="error">{search.error}</p>
    {:else}
      {#if search.done}
        <p>
          {t("search.replaced", {
            count: String(search.done.matches),
            files: String(search.done.files),
          })}
        </p>
      {/if}
      {#if search.busy && !result}
        <p>{t("search.searching")}</p>
      {:else if result?.found.truncated}
        <p>{t("search.truncated", { count: String(count) })}</p>
      {:else if count}
        <p>{t("search.summary", { count: String(count), files: String(files.length) })}</p>
      {:else if result && !search.done}
        <p>{t("search.noMatches")}</p>
      {/if}
    {/if}
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="results" onkeydown={arrows}>
    {#each files as file (file.path)}
      <h3 title={file.name}>
        <span class="name">{baseName(file.name)}</span>
        <span class="folder">{folderOf(file.name)}</span>
        <span class="count">{file.matches.length}</span>
      </h3>
      <ul>
        {#each file.matches as match (`${match.line}:${match.column}`)}
          <li>
            <button type="button" class="match" onclick={() => open(file, match)}>
              {match.before}<mark>{match.text}</mark>{match.after}
            </button>
          </li>
        {/each}
      </ul>
    {/each}
  </div>
{/if}

<style>
  .message,
  .status p {
    padding: 4px 16px;
    color: var(--descriptionForeground);
  }

  .status .error {
    color: var(--errorForeground);
    overflow-wrap: anywhere;
    user-select: text;
  }

  .form {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 6px;
    padding: 2px 8px 4px 16px;
  }

  /* The button goes below a field that a narrow side bar would leave no room in. */
  .replace {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .replace .field {
    flex-basis: 110px;
  }

  .field {
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
    height: 26px;
    padding-right: 2px;
    border: 1px solid var(--menu-border);
    border-radius: 4px;
    background: var(--input-background);
  }

  .field:focus-within {
    border-color: var(--focusBorder);
  }

  input {
    flex: 1;
    width: 0;
    height: 100%;
    padding: 0 6px;
    border: 0;
    background: none;
    color: var(--foreground);
    font: inherit;
    outline: none;
    user-select: text;
  }

  input::placeholder {
    color: var(--descriptionForeground);
  }

  .toggle {
    flex: none;
    width: 22px;
    height: 20px;
    border-radius: 3px;
    color: var(--descriptionForeground);
    font-size: 12px;
  }

  .wholeWord {
    text-decoration: underline;
  }

  .toggle:hover {
    background: var(--list-hoverBackground);
    color: var(--foreground);
  }

  .toggle[aria-pressed="true"] {
    background: var(--list-activeSelectionBackground);
    color: var(--foreground);
  }

  .all {
    flex: none;
    height: 26px;
    margin-left: auto;
    padding: 0 8px;
    border-radius: 4px;
    background: var(--button-secondaryBackground);
  }

  .all:hover:enabled {
    filter: brightness(1.12);
  }

  .all:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .results {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-bottom: 8px;
  }

  h3 {
    display: flex;
    gap: 6px;
    align-items: baseline;
    margin: 0;
    padding: 6px 8px 2px 16px;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .name,
  .folder {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .name {
    flex: 0 1 auto;
  }

  .folder {
    flex: 1 1 0;
    color: var(--descriptionForeground);
    font-size: 12px;
    font-weight: 400;
  }

  .count {
    color: var(--descriptionForeground);
    font-size: 12px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .match {
    display: block;
    width: 100%;
    overflow: hidden;
    padding: 2px 8px 2px 24px;
    text-align: left;
    text-overflow: ellipsis;
    white-space: pre;
  }

  .match:hover {
    background: var(--list-hoverBackground);
  }

  mark {
    border-radius: 2px;
    background: var(--selection-background);
    color: inherit;
  }
</style>
