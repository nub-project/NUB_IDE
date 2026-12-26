import { tick } from "svelte";
import { createCommandRegistry, titleOf } from "../core/commands";
import { t } from "../core/i18n";
import { formatKeybinding, keybindings } from "../core/keybindings";
import { initialLayout, selectView, type Layout } from "../core/layout";
import { backend, describeError } from "./backend";
import { installFromFolder, installFromZip } from "./manage.svelte";
import { hosted } from "./extension-host.svelte";
import { pickFrom, showPicker } from "./picker.svelte";
import { focusSearch } from "./search.svelte";
import { runFile, runnerOf } from "./run.svelte";
import {
  closeTerminal,
  focusTerminal,
  newTerminal,
  panelHasFocus,
  terminals,
} from "./terminals.svelte";
import {
  activeDocument,
  closeAllTabs,
  closeEditor,
  deleteSelected,
  focusSoon,
  moveTab,
  newUntitled,
  openSettings,
  pickAndOpenFile,
  pickFolder,
  saveActive,
  splitEditor,
  startCreating,
  startRenaming,
  tell,
} from "./workspace.svelte";

export const layout: Layout = $state({ ...initialLayout });

function showPanel(tab: Layout["panelTab"]): void {
  layout.panelTab = tab;
  layout.panelVisible = true;
  if (tab === "terminal") enterTerminal();
}

// A shell starts when one is first asked for, not with the editor.
function enterTerminal(): void {
  if (terminals.active === undefined) newTerminal();
  else focusTerminal();
}

function togglePanel(): void {
  const focused = panelHasFocus();
  layout.panelVisible = !layout.panelVisible;
  if (layout.panelVisible) {
    if (layout.panelTab === "terminal") enterTerminal();
  } else if (focused) focusSoon();
}

function openTerminal(shell?: string): void {
  layout.panelTab = "terminal";
  layout.panelVisible = true;
  newTerminal(undefined, shell);
}

async function openShell(): Promise<void> {
  try {
    const shells = await backend.listShells();
    const signal = new AbortController().signal;
    const shell = await pickFrom(shells, t("terminal.chooseShell"), signal);
    if (shell !== undefined) openTerminal(shell);
  } catch (error) {
    tell(describeError(error));
  }
}

function showView(view: Layout["view"]): void {
  layout.view = view;
  layout.sideBarVisible = true;
}

// Names are typed into the tree, so the tree has to be on screen.
function createInExplorer(isDir: boolean): void {
  showView("explorer");
  void startCreating(isDir);
}

// What was installed is shown in the list.
function installExtension(install: () => Promise<void>): void {
  showView("extensions");
  void install();
}

function searchInFolder(): void {
  showView("search");
  void tick().then(focusSearch);
}

function renameInExplorer(): void {
  showView("explorer");
  startRenaming();
}

export const commands = createCommandRegistry([
  { id: "view.explorer", title: "view.explorer", run: () => selectView(layout, "explorer") },
  { id: "view.search", title: "view.search", run: () => selectView(layout, "search") },
  { id: "view.extensions", title: "view.extensions", run: () => selectView(layout, "extensions") },
  {
    id: "extensions.installFolder",
    title: "command.installFromFolder",
    run: () => installExtension(installFromFolder),
  },
  {
    id: "extensions.installZip",
    title: "command.installFromZip",
    run: () => installExtension(installFromZip),
  },
  { id: "panel.terminal", title: "panel.terminal", run: () => showPanel("terminal") },
  { id: "panel.problems", title: "panel.problems", run: () => showPanel("problems") },
  {
    id: "workbench.showCommands",
    title: "command.showCommands",
    run: () => showPicker("commands"),
  },
  { id: "workbench.quickOpen", title: "command.quickOpen", run: () => showPicker("files") },
  { id: "workbench.searchFolder", title: "command.searchFolder", run: searchInFolder },
  {
    id: "workbench.toggleSideBar",
    title: "command.toggleSideBar",
    run: () => (layout.sideBarVisible = !layout.sideBarVisible),
  },
  {
    id: "workbench.togglePanel",
    title: "command.togglePanel",
    run: togglePanel,
  },
  { id: "terminal.new", title: "command.newTerminal", run: () => openTerminal() },
  {
    id: "terminal.newWithShell",
    title: "command.newTerminalWith",
    run: () => void openShell(),
  },
  { id: "terminal.close", title: "command.closeTerminal", run: () => closeTerminal() },
  { id: "workbench.selectTheme", title: "command.selectTheme", run: () => showPicker("themes") },
  { id: "workbench.openSettings", title: "command.openSettings", run: () => void openSettings() },
  { id: "workbench.openFolder", title: "command.openFolder", run: () => void pickFolder() },
  { id: "file.newUntitled", title: "command.newUntitled", run: newUntitled },
  { id: "file.open", title: "command.openFile", run: () => void pickAndOpenFile() },
  { id: "file.save", title: "command.save", run: () => void saveActive() },
  { id: "file.saveAs", title: "command.saveAs", run: () => void saveActive(true) },
  {
    id: "file.run",
    title: "command.runFile",
    run: () => void runFile(activeDocument()),
    when: () => !!runnerOf(activeDocument()),
  },
  { id: "editor.closeTab", title: "command.closeTab", run: () => void closeEditor() },
  { id: "editor.split", title: "command.splitEditor", run: splitEditor },
  { id: "editor.moveToOtherGroup", title: "command.moveToOtherGroup", run: () => moveTab() },
  { id: "editor.closeAllTabs", title: "command.closeAllTabs", run: () => void closeAllTabs() },
  { id: "explorer.newFile", title: "command.newFile", run: () => createInExplorer(false) },
  { id: "explorer.newFolder", title: "command.newFolder", run: () => createInExplorer(true) },
  { id: "explorer.rename", title: "command.rename", run: renameInExplorer },
  { id: "explorer.delete", title: "command.delete", run: () => void deleteSelected() },
]);

// The editor's own come first, so they win.
export const allKeybindings = () => [...keybindings, ...hosted.keybindings];

export function shortcutLabel(command: string): string | undefined {
  const binding = allKeybindings().find((candidate) => candidate.command === command);
  return binding && formatKeybinding(binding);
}

export function commandTooltip(command: string): string {
  const title = titleOf(commands.get(command));
  const shortcut = shortcutLabel(command);
  return shortcut ? `${title} (${shortcut})` : title;
}
