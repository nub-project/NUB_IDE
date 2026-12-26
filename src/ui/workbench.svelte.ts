import { createCommandRegistry } from "../core/commands";
import { t } from "../core/i18n";
import { formatKeybinding, keybindings } from "../core/keybindings";
import { initialLayout, selectView, type Layout } from "../core/layout";
import {
  closeDocument,
  deleteSelected,
  newUntitled,
  pickAndOpenFile,
  pickFolder,
  saveActive,
  startCreating,
  startRenaming,
} from "./workspace.svelte";

export const layout: Layout = $state({ ...initialLayout });

function showPanel(tab: Layout["panelTab"]): void {
  layout.panelTab = tab;
  layout.panelVisible = true;
}

// The name of a new entry is typed into the tree, so the tree has to be on screen.
function createInExplorer(isDir: boolean): void {
  layout.view = "explorer";
  layout.sideBarVisible = true;
  void startCreating(isDir);
}

export const commands = createCommandRegistry([
  { id: "view.explorer", title: "view.explorer", run: () => selectView(layout, "explorer") },
  { id: "view.search", title: "view.search", run: () => selectView(layout, "search") },
  { id: "view.extensions", title: "view.extensions", run: () => selectView(layout, "extensions") },
  { id: "panel.terminal", title: "panel.terminal", run: () => showPanel("terminal") },
  { id: "panel.problems", title: "panel.problems", run: () => showPanel("problems") },
  {
    id: "workbench.toggleSideBar",
    title: "command.toggleSideBar",
    run: () => (layout.sideBarVisible = !layout.sideBarVisible),
  },
  {
    id: "workbench.togglePanel",
    title: "command.togglePanel",
    run: () => (layout.panelVisible = !layout.panelVisible),
  },
  { id: "workbench.openFolder", title: "command.openFolder", run: () => void pickFolder() },
  { id: "file.newUntitled", title: "command.newUntitled", run: newUntitled },
  { id: "file.open", title: "command.openFile", run: () => void pickAndOpenFile() },
  { id: "file.save", title: "command.save", run: () => void saveActive() },
  { id: "file.saveAs", title: "command.saveAs", run: () => void saveActive(true) },
  { id: "editor.closeTab", title: "command.closeTab", run: () => void closeDocument() },
  { id: "explorer.newFile", title: "command.newFile", run: () => createInExplorer(false) },
  { id: "explorer.newFolder", title: "command.newFolder", run: () => createInExplorer(true) },
  { id: "explorer.rename", title: "command.rename", run: startRenaming },
  { id: "explorer.delete", title: "command.delete", run: () => void deleteSelected() },
]);

export function shortcutLabel(command: string): string | undefined {
  const binding = keybindings.find((candidate) => candidate.command === command);
  return binding && formatKeybinding(binding);
}

export function commandTooltip(command: string): string {
  const title = t(commands.get(command).title);
  const shortcut = shortcutLabel(command);
  return shortcut ? `${title} (${shortcut})` : title;
}
