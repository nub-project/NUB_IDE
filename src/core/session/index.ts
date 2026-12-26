import { createGroups, show, type Groups, type Tab } from "../groups";
import { isObject } from "../highlight/json";
import { initialLayout, type Layout } from "../layout";

/** `view` is whatever the editor keeps about the cursor and scroll of a document. */
export type StoredTab = "settings" | { path: string; view?: object };

interface StoredGroup {
  tabs: StoredTab[];
  active: number;
}

export interface Session {
  folder: string | undefined;
  groups: StoredGroup[];
  focused: number;
  layout: Layout;
}

export interface Snapshot {
  folder: string | undefined;
  groups: Groups;
  layout: Layout;
  pathOf(id: number): string | undefined;
  viewOf(group: number, id: number): object | undefined;
}

/** Documents without a path have nothing to come back from, so they are left out. */
export function capture({ folder, groups, layout, pathOf, viewOf }: Snapshot): Session {
  const stored = groups.list.map((group) => {
    let active = 0;
    const tabs = group.tabs.flatMap((tab): StoredTab[] => {
      const path = tab === "settings" ? undefined : pathOf(tab);
      if (tab !== "settings" && path === undefined) return [];
      return [tab === "settings" ? tab : { path: path!, view: viewOf(group.id, tab) }];
    });
    // Where the active tab is among those kept, or would have been.
    for (const tab of group.tabs.slice(0, group.tabs.indexOf(group.active!))) {
      if (tab === "settings" || pathOf(tab) !== undefined) active++;
    }
    return { tabs, active: Math.max(0, Math.min(active, tabs.length - 1)) };
  });
  const focused = groups.list.findIndex((group) => group.id === groups.focused);
  return { folder, groups: stored, focused, layout: { ...layout } };
}

function parseTab(value: unknown): StoredTab[] {
  if (value === "settings") return [value];
  if (!isObject(value) || typeof value.path !== "string") return [];
  return [{ path: value.path, view: isObject(value.view) ? value.view : undefined }];
}

const choices: Partial<Record<keyof Layout, string[]>> = {
  view: ["explorer", "search", "extensions"],
  panelTab: ["terminal", "problems"],
};

function parseLayout(value: unknown): Layout {
  const stored = isObject(value) ? value : {};
  const entries = Object.entries(initialLayout).map(([key, initial]) => {
    const found = stored[key];
    const allowed = choices[key as keyof Layout];
    const fits =
      typeof found === typeof initial &&
      (typeof found !== "number" || Number.isFinite(found)) &&
      (!allowed || allowed.includes(found as string));
    return [key, fits ? found : initial];
  });
  return Object.fromEntries(entries) as Layout;
}

/** Undefined when the text is no session; anything wrong inside one is dropped. */
export function parseSession(text: string): Session | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(value)) return undefined;
  const groups = (Array.isArray(value.groups) ? value.groups : [])
    .filter(isObject)
    .slice(0, 2)
    .map((group) => ({
      tabs: (Array.isArray(group.tabs) ? group.tabs : []).flatMap(parseTab),
      active: typeof group.active === "number" ? group.active : 0,
    }));
  return {
    folder: typeof value.folder === "string" ? value.folder : undefined,
    groups,
    focused: typeof value.focused === "number" ? value.focused : 0,
    layout: parseLayout(value.layout),
  };
}

export interface RestoredView {
  group: number;
  id: number;
  view: object;
}

/** `open` resolves to the id of the document, or to undefined when the file cannot be opened. */
export async function restoreGroups(
  session: Session,
  open: (path: string) => Promise<number | undefined>,
): Promise<{ groups: Groups; views: RestoredView[] }> {
  const opened = new Map<string, number | undefined>();
  const restored: { tabs: Tab[]; active: Tab; focused: boolean }[] = [];
  const views: RestoredView[] = [];
  for (const [index, { tabs, active }] of session.groups.entries()) {
    const group = restored.length + 1;
    const found: Tab[] = [];
    let before = 0;
    for (const [at, tab] of tabs.entries()) {
      let id: Tab | undefined = "settings";
      if (tab !== "settings") {
        if (!opened.has(tab.path)) opened.set(tab.path, await open(tab.path));
        id = opened.get(tab.path);
        if (id !== undefined && tab.view) views.push({ group, id, view: tab.view });
      }
      if (id === undefined || found.includes(id)) continue;
      found.push(id);
      if (at < active) before++;
    }
    if (!found.length) continue;
    const focused = index === session.focused;
    restored.push({ tabs: found, active: found[Math.min(before, found.length - 1)]!, focused });
  }

  const groups = createGroups();
  for (const [index, { tabs, active }] of restored.entries()) {
    if (index) groups.list.push({ id: ++groups.lastId, tabs: [], active: undefined });
    const id = groups.list[index]!.id;
    for (const tab of [...tabs, active]) show(groups, tab, id);
  }
  const focused = Math.max(
    0,
    restored.findIndex((group) => group.focused),
  );
  groups.focused = groups.list[focused]!.id;
  return { groups, views };
}
