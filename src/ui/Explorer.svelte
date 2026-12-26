<script lang="ts">
  import { rows, selectedRow, type Entry, type Row } from "../core/explorer";
  import { languageFor } from "../core/highlight/languages";
  import { t } from "../core/i18n";
  import ContextMenu from "./ContextMenu.svelte";
  import Icon from "./Icon.svelte";
  import NameInput from "./NameInput.svelte";
  import { commands } from "./workbench.svelte";
  import { activate, activeTheme, pressInTree, treeId, workspace } from "./workspace.svelte";

  type Line = { row: Row | undefined; depth: number; isDir: boolean };

  const tree = $derived(workspace.tree);
  let menu = $state<{ x: number; y: number }>();

  // A new entry is typed on a line of its own, first inside its folder.
  const lines = $derived.by(() => {
    if (!tree) return [];
    const all: Line[] = rows(tree).map((row) => ({
      row,
      depth: row.depth,
      isDir: row.entry.isDir,
    }));
    const draft = workspace.draft;
    if (draft && !("path" in draft)) {
      const parent = all.findIndex((line) => line.row?.entry.path === draft.dir);
      const depth = (all[parent]?.depth ?? -1) + 1;
      all.splice(parent + 1, 0, { row: undefined, depth, isDir: draft.isDir });
    }
    return all;
  });

  const selectedIndex = $derived(
    lines.findIndex((line) => line.row && line.row.entry.path === tree?.selected),
  );
  const rowId = (index: number) => `${treeId}-${index}`;

  $effect(() => {
    if (selectedIndex >= 0) {
      document.getElementById(rowId(selectedIndex))?.scrollIntoView({ block: "nearest" });
    }
  });

  const renaming = (entry: Entry) =>
    workspace.draft && "path" in workspace.draft && workspace.draft.path === entry.path;

  const menuItems = $derived([
    { command: "explorer.newFile" },
    { command: "explorer.newFolder" },
    ...(tree && selectedRow(tree)
      ? [
          { command: "explorer.rename", key: "F2" },
          { command: "explorer.delete", key: "Delete" },
        ]
      : []),
  ]);

  const iconOf = (path: string) =>
    workspace.icons.get(languageFor(path, workspace.languages))?.[
      activeTheme()?.theme.type ?? "dark"
    ];

  function openMenu(event: MouseEvent, entry: Entry | undefined) {
    event.preventDefault();
    event.stopPropagation();
    if (!tree) return;
    tree.selected = entry?.path;
    menu = { x: event.clientX, y: event.clientY };
  }

  function closeMenu() {
    menu = undefined;
    // Not deferred: the chosen command may focus its own input right after this.
    document.getElementById(treeId)?.focus();
  }

  function keydown(event: KeyboardEvent) {
    if (!tree || event.ctrlKey || event.altKey || event.metaKey) return;
    const row = selectedRow(tree);
    if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
      const line = document.getElementById(rowId(selectedIndex)) ?? event.target;
      const box = (line as HTMLElement).getBoundingClientRect();
      menu = { x: box.left + 24, y: row ? box.bottom : box.top };
    } else if (event.shiftKey) {
      return;
    } else if (event.key === "Enter" || event.key === " ") {
      if (row) void activate(row.entry);
    } else if (event.key === "F2") {
      commands.execute("explorer.rename");
    } else if (event.key === "Delete") {
      commands.execute("explorer.delete");
    } else if (/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(event.key)) {
      void pressInTree(event.key);
    } else {
      return;
    }
    event.preventDefault();
  }
</script>

{#if tree}
  <!-- Keys are handled by the tree, which names the selected row with aria-activedescendant. -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    id={treeId}
    class="tree"
    role="tree"
    tabindex="0"
    aria-label={t("explorer.label")}
    aria-activedescendant={selectedIndex >= 0 ? rowId(selectedIndex) : undefined}
    onkeydown={keydown}
    oncontextmenu={(event) => openMenu(event, undefined)}
  >
    {#each lines as line, index (line.row?.entry.path ?? "")}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
      <div
        id={rowId(index)}
        class="row"
        role="treeitem"
        aria-level={line.depth + 1}
        aria-selected={index === selectedIndex}
        aria-expanded={line.row && line.isDir ? line.row.expanded : undefined}
        style:padding-left="{8 + line.depth * 12}px"
        title={line.row?.entry.name}
        onclick={() => line.row && activate(line.row.entry)}
        oncontextmenu={(event) => openMenu(event, line.row?.entry)}
      >
        <span class={["twist", { open: line.row?.expanded }]}>
          {#if line.isDir}<Icon name="chevron" size={12} />{/if}
        </span>
        {const icon = $derived(line.row && !line.isDir ? iconOf(line.row.entry.path) : undefined)}
        <span class="kind">
          {#if icon}
            <img src={icon} alt="" />
          {:else}
            <Icon name={line.isDir ? "folder" : "file"} size={15} />
          {/if}
        </span>
        {#if !line.row}
          <NameInput
            initial=""
            label={t(line.isDir ? "explorer.newFolderName" : "explorer.newName")}
          />
        {:else if renaming(line.row.entry)}
          <NameInput initial={line.row.entry.name} label={t("explorer.renameName")} />
        {:else}
          <span class="name">{line.row.entry.name}</span>
        {/if}
      </div>
    {/each}
  </div>
  {#if menu}
    <ContextMenu x={menu.x} y={menu.y} items={menuItems} onclose={closeMenu} />
  {/if}
{:else}
  <div class="empty">
    <p>{t("explorer.empty")}</p>
    <button type="button" onclick={() => commands.execute("workbench.openFolder")}>
      {t("command.openFolder")}
    </button>
  </div>
{/if}

<style>
  .tree {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-bottom: 24px;
    outline: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding-right: 8px;
    white-space: nowrap;
    cursor: pointer;
  }

  .row:hover {
    background: var(--list-hoverBackground);
  }

  .row[aria-selected="true"] {
    background: var(--list-inactiveSelectionBackground);
  }

  .tree:focus .row[aria-selected="true"] {
    background: var(--list-activeSelectionBackground);
  }

  /* With nothing selected the ring is the only sign that the tree has the keyboard. */
  .tree:focus-visible:not([aria-activedescendant]) {
    outline: 1px solid var(--focusBorder);
    outline-offset: -1px;
  }

  .twist,
  .kind {
    display: grid;
    flex: none;
    place-items: center;
    width: 15px;
    color: var(--descriptionForeground);
  }

  .row[aria-selected="true"] span {
    color: var(--foreground);
  }

  .kind img {
    width: 15px;
    height: 15px;
    object-fit: contain;
  }

  .twist {
    width: 12px;
  }

  .twist.open :global(svg) {
    transform: rotate(90deg);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .empty {
    padding: 4px 16px;
    color: var(--descriptionForeground);
  }

  .empty button {
    width: 100%;
    margin-top: 12px;
    padding: 6px 10px;
    border-radius: 4px;
    background: var(--button-background);
    color: var(--button-foreground);
    font-weight: 600;
  }

  .empty button:hover {
    filter: brightness(1.08);
  }
</style>
