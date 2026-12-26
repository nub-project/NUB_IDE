import { describe, expect, it } from "vitest";
import { clamp, initialLayout, panelRange, selectView, sideBarRange } from ".";

describe("layout", () => {
  it("switches views, and hides the side bar when the shown view is selected again", () => {
    const layout = { ...initialLayout };
    selectView(layout, "search");
    expect(layout).toMatchObject({ view: "search", sideBarVisible: true });
    selectView(layout, "search");
    expect(layout.sideBarVisible).toBe(false);
    selectView(layout, "search");
    expect(layout.sideBarVisible).toBe(true);
  });

  it("keeps panel sizes inside what the window can hold", () => {
    expect(clamp(5000, sideBarRange(1200))).toBe(600);
    expect(clamp(5000, sideBarRange(640))).toBe(268);
    expect(clamp(10, sideBarRange(1200))).toBe(180);
    expect(clamp(700, panelRange(400))).toBe(256);
    expect(panelRange(100)).toEqual({ min: 100, max: 100 });
  });
});
