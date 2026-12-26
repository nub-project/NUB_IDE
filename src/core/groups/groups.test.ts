import { describe, expect, test } from "vitest";
import {
  activeTab,
  closeTab,
  createGroups,
  holders,
  moveToOther,
  removeTab,
  reveal,
  show,
  split,
  type Groups,
  type Tab,
} from "./index";

function setup(...tabs: Tab[]) {
  const groups = createGroups();
  for (const tab of tabs) show(groups, tab);
  return groups;
}

const layout = (groups: Groups) => groups.list.map(({ tabs, active }) => ({ tabs, active }));

describe("one group", () => {
  test("a tab is added once and becomes active", () => {
    const groups = setup(1, 2, 1);
    expect(layout(groups)).toEqual([{ tabs: [1, 2], active: 1 }]);
  });

  test("closing the active tab activates its neighbour", () => {
    const groups = setup(1, 2, 3);
    show(groups, 2);
    closeTab(groups, 1, 2);
    expect(activeTab(groups)).toBe(3);
    closeTab(groups, 1, 3);
    expect(activeTab(groups)).toBe(1);
    closeTab(groups, 1, 1);
    expect(activeTab(groups)).toBeUndefined();
    expect(groups.list).toHaveLength(1);
  });

  test("closing another tab keeps the active one", () => {
    const groups = setup(1, 2);
    closeTab(groups, 1, 1);
    expect(activeTab(groups)).toBe(2);
  });
});

describe("split", () => {
  test("shows the active document in a second group and focuses it", () => {
    const groups = setup(1, 2);
    split(groups);
    expect(layout(groups)).toEqual([
      { tabs: [1, 2], active: 2 },
      { tabs: [2], active: 2 },
    ]);
    expect(groups.focused).toBe(groups.list[1]!.id);
    expect(holders(groups, 2)).toHaveLength(2);
  });

  test("never makes a third group", () => {
    const groups = setup(1);
    split(groups);
    show(groups, 2);
    split(groups);
    expect(layout(groups)).toEqual([
      { tabs: [1, 2], active: 2 },
      { tabs: [1, 2], active: 2 },
    ]);
    expect(groups.focused).toBe(1);
  });

  test("needs an active document", () => {
    for (const groups of [setup(), setup("settings")]) {
      split(groups);
      expect(groups.list).toHaveLength(1);
    }
  });
});

describe("moving", () => {
  test("a tab goes to a new second group", () => {
    const groups = setup(1, 2);
    moveToOther(groups, 1, 2);
    expect(layout(groups)).toEqual([
      { tabs: [1], active: 1 },
      { tabs: [2], active: 2 },
    ]);
    expect(groups.focused).toBe(groups.list[1]!.id);
  });

  test("the only tab of the only group stays", () => {
    const groups = setup(1);
    moveToOther(groups, 1, 1);
    expect(groups).toEqual(setup(1));
  });

  test("a group left empty goes away and the other keeps its id", () => {
    const groups = setup(1, 2);
    moveToOther(groups, 1, 2);
    const second = groups.list[1]!.id;
    moveToOther(groups, 1, 1);
    expect(layout(groups)).toEqual([{ tabs: [2, 1], active: 1 }]);
    expect([groups.list[0]!.id, groups.focused]).toEqual([second, second]);
  });

  test("a tab that the target already has is not doubled", () => {
    const groups = setup(1, 2);
    split(groups);
    show(groups, 3, 1);
    moveToOther(groups, 1, 2);
    expect(layout(groups)).toEqual([
      { tabs: [1, 3], active: 3 },
      { tabs: [2], active: 2 },
    ]);
  });
});

describe("two groups", () => {
  test("closing a tab in one leaves it in the other", () => {
    const groups = setup(1, 2);
    split(groups);
    closeTab(groups, 1, 2);
    expect(layout(groups)).toEqual([
      { tabs: [1], active: 1 },
      { tabs: [2], active: 2 },
    ]);
  });

  test("closing the last tab of the focused group focuses the other", () => {
    const groups = setup(1, 2);
    split(groups);
    closeTab(groups, groups.focused, 2);
    expect(groups.list).toHaveLength(1);
    expect(groups.focused).toBe(1);
  });

  test("a removed tab disappears from both", () => {
    const groups = setup(1, 2);
    split(groups);
    removeTab(groups, 2);
    expect(layout(groups)).toEqual([{ tabs: [1], active: 1 }]);
  });

  test("a tab is revealed where it is, and in the focused group when it can be", () => {
    const groups = setup(1, 2);
    split(groups);
    reveal(groups, 1);
    expect(groups.focused).toBe(1);
    reveal(groups, 2);
    expect(groups.focused).toBe(1);
    reveal(groups, 3);
    expect(groups.list[0]!.tabs).toEqual([1, 2, 3]);
  });
});
