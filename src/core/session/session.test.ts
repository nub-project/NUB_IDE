import { describe, expect, test } from "vitest";
import { createGroups, show, split, type Groups } from "../groups";
import { initialLayout } from "../layout";
import { capture, parseSession, restoreGroups, type Session } from "./index";

const paths: Record<number, string> = { 1: "/f/a", 2: "/f/b" };

function twoGroups(): Groups {
  const groups = createGroups();
  for (const tab of [1, 3, 2, "settings"] as const) show(groups, tab);
  show(groups, 2);
  split(groups);
  return groups;
}

const captured = (groups = twoGroups()) =>
  capture({
    folder: "/f",
    groups,
    layout: { ...initialLayout, sideBarWidth: 333, panelVisible: false },
    pathOf: (id) => paths[id],
    viewOf: (group, id) => ({ line: group * 10 + id }),
  });

function opener(missing: string[] = []) {
  const asked: string[] = [];
  const open = async (path: string) => {
    asked.push(path);
    return missing.includes(path) ? undefined : asked.length + 100;
  };
  return { asked, open };
}

const layout = (groups: Groups) => groups.list.map(({ tabs, active }) => ({ tabs, active }));

describe("capture", () => {
  test("keeps paths and views and leaves out untitled documents", () => {
    const session = captured();
    expect(session.groups).toEqual([
      {
        tabs: [
          { path: "/f/a", view: { line: 11 } },
          { path: "/f/b", view: { line: 12 } },
          "settings",
        ],
        active: 1,
      },
      { tabs: [{ path: "/f/b", view: { line: 22 } }], active: 0 },
    ]);
    expect(session.focused).toBe(1);
  });

  test("survives being written and read back", () => {
    const session = captured();
    expect(parseSession(JSON.stringify(session))).toEqual(session);
  });
});

describe("parsing", () => {
  test("rejects what is not a session", () => {
    for (const text of ["", "{", "null", "[1]"]) expect(parseSession(text)).toBeUndefined();
  });

  test("drops what is wrong and keeps the rest", () => {
    const session = parseSession(
      JSON.stringify({
        folder: 5,
        groups: [null, { tabs: ["settings", { path: 1 }, { path: "a", view: 2 }] }],
        layout: { view: "nowhere", sideBarWidth: "wide", panelVisible: false },
      }),
    );
    expect(session).toEqual({
      folder: undefined,
      groups: [{ tabs: ["settings", { path: "a", view: undefined }], active: 0 }],
      focused: 0,
      layout: { ...initialLayout, panelVisible: false },
    });
  });
});

describe("restoring groups", () => {
  test("opens a shared file once and returns to the same groups", async () => {
    const { asked, open } = opener();
    const { groups, views } = await restoreGroups(captured(), open);
    expect(asked).toEqual(["/f/a", "/f/b"]);
    expect(layout(groups)).toEqual([
      { tabs: [101, 102, "settings"], active: 102 },
      { tabs: [102], active: 102 },
    ]);
    expect(groups.focused).toBe(groups.list[1]!.id);
    expect(groups.lastId).toBe(2);
    expect(views.map(({ group, id }) => [group, id])).toEqual([
      [1, 101],
      [1, 102],
      [2, 102],
    ]);
  });

  test("skips missing files and drops the group they leave empty", async () => {
    const { groups } = await restoreGroups(captured(), opener(["/f/b"]).open);
    expect(layout(groups)).toEqual([{ tabs: [101, "settings"], active: "settings" }]);
    expect(groups.focused).toBe(groups.list[0]!.id);
  });

  test("gives one empty group when nothing is left", async () => {
    const session: Session = { ...captured(), groups: [] };
    const { groups } = await restoreGroups(session, opener().open);
    expect(groups).toEqual(createGroups());
  });

  test("keeps views with their group when the first one is dropped", async () => {
    const session = captured();
    session.groups[0]!.tabs = [{ path: "/gone" }];
    const { groups, views } = await restoreGroups(session, opener(["/gone"]).open);
    expect(layout(groups)).toEqual([{ tabs: [102], active: 102 }]);
    expect(views).toEqual([{ group: groups.list[0]!.id, id: 102, view: { line: 22 } }]);
  });
});
