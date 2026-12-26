/** A document id, or the settings, which have no document. */
export type Tab = number | "settings";

export interface Group {
  // Stays the same when the other group disappears, so that the UI keeps this one's editor.
  id: number;
  tabs: Tab[];
  active: Tab | undefined;
}

// One or two groups. A group is empty only when it is the only one.
export interface Groups {
  list: Group[];
  focused: number;
  lastId: number;
}

export function createGroups(): Groups {
  return { list: [{ id: 1, tabs: [], active: undefined }], focused: 1, lastId: 1 };
}

const groupOf = (groups: Groups, id: number) => groups.list.find((group) => group.id === id)!;

export const focusedGroup = (groups: Groups) => groupOf(groups, groups.focused);

export const activeTab = (groups: Groups) => focusedGroup(groups).active;

export const holders = (groups: Groups, tab: Tab) =>
  groups.list.filter((group) => group.tabs.includes(tab));

/** Activates the tab in a group, adding it there first when needed, and focuses the group. */
export function show(groups: Groups, tab: Tab, id = groups.focused): void {
  const group = groupOf(groups, id);
  if (!group.tabs.includes(tab)) group.tabs.push(tab);
  group.active = tab;
  groups.focused = id;
}

/** Shows the tab where it already is, preferably without leaving the focused group. */
export function reveal(groups: Groups, tab: Tab): void {
  const found = holders(groups, tab);
  show(groups, tab, (found.find(({ id }) => id === groups.focused) ?? found[0])?.id);
}

function other(groups: Groups, id: number): Group {
  let found = groups.list.find((group) => group.id !== id);
  if (!found) {
    groups.list.push({ id: ++groups.lastId, tabs: [], active: undefined });
    // Read back, so that the caller gets the reactive record when the list is reactive.
    found = groups.list.at(-1)!;
  }
  return found;
}

/** Shows the active document in both groups. The settings exist only once. */
export function split(groups: Groups): void {
  const tab = activeTab(groups);
  if (typeof tab === "number") show(groups, tab, other(groups, groups.focused).id);
}

export function moveToOther(groups: Groups, from: number, tab: Tab): void {
  // The new group would be all that is left.
  if (groups.list.length === 1 && groupOf(groups, from).tabs.length === 1) return;
  show(groups, tab, other(groups, from).id);
  closeTab(groups, from, tab);
}

export function closeTab(groups: Groups, id: number, tab: Tab): void {
  const group = groupOf(groups, id);
  const index = group.tabs.indexOf(tab);
  if (index < 0) return;
  group.tabs.splice(index, 1);
  if (group.active === tab) group.active = group.tabs[index] ?? group.tabs[index - 1];
  if (group.tabs.length || groups.list.length === 1) return;
  groups.list.splice(groups.list.indexOf(group), 1);
  if (groups.focused === id) groups.focused = groups.list[0]!.id;
}

export function removeTab(groups: Groups, tab: Tab): void {
  for (const { id } of holders(groups, tab)) closeTab(groups, id, tab);
}
