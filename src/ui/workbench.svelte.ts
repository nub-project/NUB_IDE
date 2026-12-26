import { createCommandRegistry } from "../core/commands";
import { t } from "../core/i18n";
import { formatKeybinding, keybindings } from "../core/keybindings";
import { initialLayout, selectView, type Layout } from "../core/layout";

export const layout: Layout = $state({ ...initialLayout });

function showPanel(tab: Layout["panelTab"]): void {
  layout.panelTab = tab;
  layout.panelVisible = true;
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
