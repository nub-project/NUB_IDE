<script lang="ts">
  import { isDirty, type Document } from "../core/documents";
  import { baseName, parentPath } from "../core/explorer";
  import { t } from "../core/i18n";
  import ContextMenu from "./ContextMenu.svelte";
  import Icon from "./Icon.svelte";
  import {
    closeDocument,
    closeSettings,
    documentName,
    openSettings,
    settingsShown,
    showDocument,
    workspace,
  } from "./workspace.svelte";

  const list = $derived(workspace.documents.list);

  const tabs = $derived([
    ...list.map((doc) => ({
      key: doc.id,
      name: documentName(doc),
      title: doc.path ?? documentName(doc),
      hint: folderHint(doc),
      active: doc.id === workspace.documents.active,
      dirty: isDirty(doc),
      show: () => showDocument(doc.id),
      select: () => (workspace.documents.active = doc.id),
      close: () => void closeDocument(doc),
    })),
    ...(workspace.settingsOpen
      ? [
          {
            key: "settings",
            name: t("settings.title"),
            title: t("settings.title"),
            hint: undefined,
            active: settingsShown(),
            dirty: false,
            show: () => void openSettings(),
            select: () => void openSettings(),
            close: closeSettings,
          },
        ]
      : []),
  ]);

  let menu = $state<{ x: number; y: number; tab: HTMLElement }>();

  function openMenu(event: MouseEvent & { currentTarget: HTMLElement }) {
    event.preventDefault();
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

<div class="tabs" role="tablist" aria-label={t("tabs.label")}>
  {#each tabs as tab, index (tab.key)}
    {const active = $derived(tab.active)}
    {const label = $derived(t(tab.dirty ? "tab.closeUnsaved" : "tab.close", { name: tab.name }))}
    <div
      class={["tab", { active, dirty: tab.dirty }]}
      role="presentation"
      {@attach (element) => reveal(element, active)}
      onmousedown={(event) => event.button === 1 && event.preventDefault()}
      onauxclick={(event) => event.button === 1 && tab.close()}
      oncontextmenu={openMenu}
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
    items={[{ command: "editor.closeAllTabs" }]}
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
