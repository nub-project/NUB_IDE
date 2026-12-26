<script lang="ts">
  import { isDirty, type Document } from "../core/documents";
  import { baseName, parentPath } from "../core/explorer";
  import { t } from "../core/i18n";
  import Icon from "./Icon.svelte";
  import { closeDocument, documentName, showDocument, workspace } from "./workspace.svelte";

  const list = $derived(workspace.documents.list);

  // Two files of one name are told apart by their folders.
  function folderHint(doc: Document): string | undefined {
    const name = documentName(doc);
    const shared = list.some((other) => other !== doc && documentName(other) === name);
    return shared && doc.path !== undefined ? baseName(parentPath(doc.path)) : undefined;
  }

  function reveal(tab: HTMLElement, active: boolean) {
    if (active) tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function keydown(event: KeyboardEvent & { currentTarget: HTMLElement }, index: number) {
    const next: Record<string, number> = {
      ArrowLeft: index - 1 + list.length,
      ArrowRight: index + 1,
      Home: 0,
      End: list.length - 1,
    };
    const target = next[event.key];
    const doc = list[(target ?? index) % list.length];
    if (!doc || (target === undefined && event.key !== "Delete")) return;
    event.preventDefault();
    if (event.key === "Delete") {
      void closeDocument(doc);
      return;
    }
    workspace.documents.active = doc.id;
    const tabs = event.currentTarget.closest("[role=tablist]")?.querySelectorAll("[role=tab]");
    (tabs?.[target! % list.length] as HTMLElement | undefined)?.focus();
  }
</script>

<div class="tabs" role="tablist" aria-label={t("tabs.label")}>
  {#each list as doc, index (doc.id)}
    {const active = $derived(doc.id === workspace.documents.active)}
    {const dirty = $derived(isDirty(doc))}
    {const hint = $derived(folderHint(doc))}
    <div
      class={["tab", { active, dirty }]}
      role="presentation"
      {@attach (element) => reveal(element, active)}
      onmousedown={(event) => event.button === 1 && event.preventDefault()}
      onauxclick={(event) => event.button === 1 && closeDocument(doc)}
    >
      <button
        type="button"
        role="tab"
        class="label"
        aria-selected={active}
        tabindex={active ? 0 : -1}
        title={doc.path ?? documentName(doc)}
        onclick={() => showDocument(doc.id)}
        onkeydown={(event) => keydown(event, index)}
      >
        <span>{documentName(doc)}</span>
        {#if hint}<span class="hint">{hint}</span>{/if}
      </button>
      <button
        type="button"
        class="close"
        tabindex="-1"
        aria-label={t(dirty ? "tab.closeUnsaved" : "tab.close", { name: documentName(doc) })}
        title={t(dirty ? "tab.closeUnsaved" : "tab.close", { name: documentName(doc) })}
        onclick={() => closeDocument(doc)}
      >
        <span class="mark"></span>
        <Icon name="close" size={14} />
      </button>
    </div>
  {/each}
</div>

<style>
  .tabs {
    display: flex;
    flex: none;
    overflow-x: auto;
    height: 34px;
    background: var(--sideBar-background);
    scrollbar-width: none;
  }

  .tab {
    display: flex;
    flex: none;
    align-items: center;
    padding-right: 6px;
    border-right: 1px solid var(--panel-border);
    color: var(--descriptionForeground);
  }

  .tab.active {
    background: var(--editor-background);
    box-shadow: inset 0 2px 0 var(--focusBorder);
    color: var(--foreground);
  }

  .tab:not(.active):hover {
    background: var(--list-hoverBackground);
  }

  .label {
    display: flex;
    gap: 6px;
    align-items: center;
    max-width: 240px;
    height: 100%;
    padding: 0 6px 0 14px;
    white-space: nowrap;
  }

  .label span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hint {
    color: var(--descriptionForeground);
    font-size: 12px;
  }

  .close {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 4px;
  }

  .close:hover {
    background: var(--list-inactiveSelectionBackground);
    color: var(--foreground);
  }

  .close > :global(*) {
    grid-area: 1 / 1;
  }

  /* The same hexagon that marks the active view. */
  .mark {
    width: 9px;
    height: 10px;
    background: var(--foreground);
    clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  }

  /* One slot: the close icon, replaced by the mark while there are unsaved changes. */
  .mark,
  .tab:not(.active, :hover) .close :global(svg),
  .tab.dirty .close :global(svg) {
    visibility: hidden;
  }

  .tab.dirty .mark {
    visibility: visible;
  }

  .tab.dirty .close:hover .mark {
    visibility: hidden;
  }

  .tab.dirty .close:hover :global(svg) {
    visibility: visible;
  }
</style>
