<script lang="ts" module>
  export interface PickItem {
    text: string;
    hint?: string | undefined;
    // Called when the row becomes the active one.
    preview?: () => void;
    run: () => void;
  }
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import { rank, segments } from "../core/fuzzy";
  import { t } from "../core/i18n";

  let {
    query = $bindable(),
    placeholder,
    items,
    paths,
    current,
    empty = t("quickPick.noMatches"),
    note,
    onclose,
  }: {
    query: string;
    placeholder: string;
    items: PickItem[];
    // The texts are file paths: the name is shown first, its folder after it.
    paths: boolean;
    // The row that is active at first, instead of the top one.
    current?: PickItem | undefined;
    // Said instead of the rows when there are none.
    empty?: string | undefined;
    note?: string | undefined;
    onclose: (accepted: boolean) => void;
  } = $props();

  const page = 10;
  const rows = $derived(rank(query, items, (item) => item.text, 100));
  // Reassigned by the keyboard and the mouse, and back to the top when the rows change.
  let active = $derived.by(() => {
    void rows;
    // With a query the best match comes first, whatever is current.
    return query
      ? 0
      : Math.max(
          rows.findIndex(({ item }) => item === current),
          0,
        );
  });
  let dialog: HTMLDialogElement;

  function show(element: HTMLDialogElement) {
    dialog = element;
    element.showModal();
    untrack(() => document.getElementById(`pick-${active}`))?.scrollIntoView({ block: "nearest" });
  }

  // Closing first hands the focus back to where it was, which removing the element would not.
  function close(accepted = false) {
    dialog.close();
    onclose(accepted);
  }

  async function accept(item: PickItem) {
    close(true);
    // The command may move the focus, so the picker has to be gone by then.
    await tick();
    item.run();
  }

  $effect(() => {
    const preview = rows[active]?.item.preview;
    if (preview) untrack(preview);
  });

  function move(to: number) {
    active = to;
    void tick().then(() =>
      document.getElementById(`pick-${to}`)?.scrollIntoView({ block: "nearest" }),
    );
  }

  function keydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    const count = rows.length;
    const next: Record<string, number> = {
      ArrowDown: (active + 1) % count,
      ArrowUp: (active - 1 + count) % count,
      PageDown: Math.min(active + page, count - 1),
      PageUp: Math.max(active - page, 0),
    };
    const target = next[event.key];
    if (target !== undefined) {
      event.preventDefault();
      if (count) move(target);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[active];
      if (row) void accept(row.item);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      event.preventDefault();
    }
  }
</script>

<!-- A press on the backdrop reports the dialog itself as its target. -->
<dialog
  {@attach show}
  aria-label={placeholder}
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  onpointerdown={(event) => event.target === dialog && close()}
>
  <div class="box">
    <!-- svelte-ignore a11y_autofocus -->
    <input
      type="text"
      role="combobox"
      autofocus
      autocomplete="off"
      spellcheck="false"
      {placeholder}
      aria-label={placeholder}
      aria-expanded="true"
      aria-controls="pick-list"
      aria-activedescendant={rows.length ? `pick-${active}` : undefined}
      bind:value={query}
      onkeydown={keydown}
    />
    <div id="pick-list" role="listbox" aria-label={placeholder}>
      {#each rows as { item, positions }, index (item)}
        <button
          type="button"
          id="pick-{index}"
          role="option"
          tabindex="-1"
          aria-selected={index === active}
          onmousemove={() => (active = index)}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => accept(item)}
        >
          {#if paths}
            {const name = $derived(
              Math.max(item.text.lastIndexOf("/"), item.text.lastIndexOf("\\")) + 1,
            )}
            <span class="label">{@render marked(item.text, positions, name)}</span>
            <span class="folder">{@render marked(item.text, positions, 0, name - 1)}</span>
          {:else}
            <span class="label">{@render marked(item.text, positions)}</span>
          {/if}
          {#if item.hint}<kbd>{item.hint}</kbd>{/if}
        </button>
      {/each}
    </div>
    {#if !rows.length}
      <p role="status">{empty}</p>
    {/if}
    {#if note}
      <p>{note}</p>
    {/if}
  </div>
</dialog>

{#snippet marked(text: string, positions: number[], start = 0, end = text.length)}
  {#each segments(text, positions, start, end) as piece, index (index)}
    {#if piece.hit}<mark>{piece.text}</mark>{:else}{piece.text}{/if}
  {/each}
{/snippet}

<style>
  /* At the top and of a fixed width, so that typing does not move the input. */
  dialog {
    width: min(600px, calc(100vw - 48px));
    margin-top: 8px;
    padding: 0;
    border: 1px solid var(--menu-border);
    border-radius: 8px;
    background: var(--menu-background);
    color: var(--foreground);
    box-shadow: 0 16px 48px var(--widget-shadow);
  }

  dialog::backdrop {
    background: transparent;
  }

  .box {
    padding: 6px;
  }

  input {
    width: 100%;
    padding: 6px 10px;
    border: 1px solid var(--menu-border);
    border-radius: 4px;
    background: var(--input-background);
    color: var(--foreground);
    font: inherit;
    caret-color: var(--focusBorder);
  }

  input::placeholder {
    color: var(--descriptionForeground);
  }

  input:focus-visible {
    border-color: var(--focusBorder);
    outline: none;
  }

  [role="listbox"] {
    max-height: min(352px, 60vh);
    margin-top: 6px;
    overflow-y: auto;
  }

  button {
    display: flex;
    align-items: baseline;
    gap: 12px;
    width: 100%;
    padding: 4px 10px;
    border-radius: 4px;
    text-align: left;
    white-space: nowrap;
  }

  button[aria-selected="true"] {
    background: var(--list-activeSelectionBackground);
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* The folder gives way to the name. */
  .folder {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--descriptionForeground);
    font-size: 12px;
    text-overflow: ellipsis;
  }

  .label:has(+ .folder) {
    flex: none;
    max-width: 100%;
  }

  mark {
    background: none;
    color: var(--focusBorder);
    font-weight: 700;
  }

  kbd {
    margin-left: auto;
    color: var(--descriptionForeground);
    font-family: "Cascadia Code", monospace;
    font-size: 12px;
  }

  button[aria-selected="true"] :is(mark, kbd, .folder) {
    color: var(--foreground);
  }

  p {
    padding: 4px 10px;
    color: var(--descriptionForeground);
  }
</style>
