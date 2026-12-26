export type ViewId = "explorer" | "search" | "extensions";
export type PanelTab = "terminal" | "problems";

export interface Layout {
  view: ViewId;
  sideBarVisible: boolean;
  sideBarWidth: number;
  panelTab: PanelTab;
  panelVisible: boolean;
  panelHeight: number;
}

export interface Range {
  min: number;
  max: number;
}

export const initialLayout: Layout = {
  view: "explorer",
  sideBarVisible: true,
  sideBarWidth: 260,
  panelTab: "terminal",
  panelVisible: true,
  panelHeight: 220,
};

export function selectView(layout: Layout, view: ViewId): void {
  layout.sideBarVisible = !(layout.sideBarVisible && layout.view === view);
  layout.view = view;
}

// The window leaves room for the activity bar and editor, or for the editor and status bar.
export const sideBarRange = (windowWidth: number): Range => range(180, 600, windowWidth - 372);
export const panelRange = (windowHeight: number): Range => range(100, 800, windowHeight - 144);

function range(min: number, limit: number, available: number): Range {
  return { min, max: Math.max(min, Math.min(limit, available)) };
}

export function clamp(size: number, { min, max }: Range): number {
  return Math.min(max, Math.max(min, size));
}
