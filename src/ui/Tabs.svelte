<script lang="ts">
  import { isDirty, type Document } from "../core/documents";
  import { show as showTab, type Group, type Tab } from "../core/groups";
  import { baseName, parentPath } from "../core/explorer";
  import { t } from "../core/i18n";
  import ContextMenu from "./ContextMenu.svelte";
  import Icon from "./Icon.svelte";
  import {
    closeEditor,
    documentById,
    documentName,
    moveTab,
    openSettings,
    showDocument,
    workspace,
  } from "./workspace.svelte";

  let { group }: { group: Group } = $props();

  const list = $derived(workspace.documents.list);
  const unfocused = $derived(workspace.groups.focused !== group.id);

  const tabs = $derived(
    group.tabs.map((key) => {
      const doc = documentById(key);
      const name = doc ? documentName(doc) : t("settings.title");
      return {
        key,
        name,
        title: doc?.deleted ? t("tab.deleted", { name: doc.path! }) : (doc?.path ?? name),
        deleted: !!doc?.deleted,
        hint: doc && folderHint(doc),
        active: key === group.active,
        dirty: !!doc && isDirty(doc),
        show: () => {
          if (doc) return showDocument(doc.id, group.id);
          showTab(workspace.groups, key, group.id);
          void openSettings();
        },
        select: () => showTab(workspace.groups, key, group.id),
        close: () => void closeEditor(key, group.id),
      };
    }),
  );

  // A tab follows the pointer once it has moved far enough not to be a click.
  let drag: { tab: Tab; x: number; y: number; moved: boolean } | undefined;

  function begin(event: PointerEvent, tab: Tab) {
    const onClose = (event.target as Element).closest(".close");
    if (event.button === 0 && !onClose) {
      drag = { tab, x: event.clientX, y: event.clientY, moved: false };
    }
  }

  function groupAt({ clientX, clientY }: PointerEvent): number | undefined {
    const found = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-group]");
    const id = Number(found?.dataset.group);
    return found && id !== group.id ? id : undefined;
  }

  function move(event: PointerEvent) {
    if (!drag) return;
    // Released where no event reached the page.
    if (!(event.buttons & 1)) return cancel();
    drag.moved ||= Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5;
    if (drag.moved) workspace.dropGroup = groupAt(event);
  }

  function drop(event: PointerEvent) {
    const tab = drag?.moved && groupAt(event) !== undefined ? drag.tab : undefined;
    cancel();
    if (tab !== undefined) moveTab(tab, group.id);
  }

  function cancel() {
    if (!drag) return;
    drag = undefined;
    workspace.dropGroup = undefined;
  }

  let menu = $state<{ x: number; y: number; tab: HTMLElement }>();

  function openMenu(event: MouseEvent & { currentTarget: HTMLElement }, select: () => void) {
    event.preventDefault();
    // The menu's commands act on the active tab.
    select();
    const tab = event.currentTarget.querySelector<HTMLElement>("[role=tab]")!;
    menu = { x: event.clientX, y: event.clientY, tab };
  }

  function closeMenu() {
    // Before the chosen command runs, so that a dialog it opens hands the focus back here.
    menu?.tab.focus();
    menu = undefined;
  }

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
      ArrowLeft: index - 1 + tabs.length,
      ArrowRight: index + 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = next[event.key];
    const tab = tabs[(target ?? index) % tabs.length];
    if (!tab || (target === undefined && event.key !== "Delete")) return;
    event.preventDefault();
    if (event.key === "Delete") {
      tab.close();
      return;
    }
    tab.select();
    const buttons = event.currentTarget.closest("[role=tablist]")?.querySelectorAll("[role=tab]");
    (buttons?.[target! % tabs.length] as HTMLElement | undefined)?.focus();
  }
</script>

<svelte:window onpointermove={move} onpointerup={drop} onpointercancel={cancel} />

<div class={["tabs", { unfocused }]} role="tablist" aria-label={t("tabs.label")}>
  {#each tabs as tab, index (tab.key)}
    {const active = $derived(tab.active)}
    {const label = $derived(t(tab.dirty ? "tab.closeUnsaved" : "tab.close", { name: tab.name }))}
    <div
      class={["tab", { active, dirty: tab.dirty, deleted: tab.deleted }]}
      role="presentation"
      {@attach (element) => reveal(element, active)}
      onmousedown={(event) => event.button === 1 && event.preventDefault()}
      onauxclick={(event) => event.button === 1 && tab.close()}
      onpointerdown={(event) => begin(event, tab.key)}
      oncontextmenu={(event) => openMenu(event, tab.select)}
    >
      <button
        type="button"
        role="tab"
        class="label"
        aria-selected={tab.active}
        tabindex={tab.active ? 0 : -1}
        title={tab.title}
        onclick={tab.show}
        onkeydown={(event) => keydown(event, index)}
      >
        <span>{tab.name}</span>
        {#if tab.hint}<span class="hint">{tab.hint}</span>{/if}
      </button>
      <button
        type="button"
        class="close"
        tabindex="-1"
        aria-label={label}
        title={label}
        onclick={tab.close}
      >
        <span class="mark"></span>
        <Icon name="close" size={14} />
      </button>
    </div>
  {/each}
</div>
{#if menu}
  <ContextMenu
    x={menu.x}
    y={menu.y}
    items={["editor.closeTab", "editor.moveToOtherGroup", "editor.closeAllTabs"].map((command) => ({
      command,
    }))}
    onclose={closeMenu}
  />
{/if}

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

  .unfocused .tab.active {
    box-shadow: inset 0 2px 0 var(--descriptionForeground);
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

  .deleted .label span:first-child {
    text-decoration: line-through;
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
