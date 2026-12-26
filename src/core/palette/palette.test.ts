import { describe, expect, it } from "vitest";
import { putFirst } from ".";

const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
const ids = (id?: string) => putFirst(items, id).map((item) => item.id);

describe("putFirst", () => {
  it("moves the item to the front and keeps the order of the rest", () => {
    expect(ids("c")).toEqual(["c", "a", "b"]);
    expect(ids("a")).toEqual(["a", "b", "c"]);
  });

  it("changes nothing without an id or with one that no longer exists", () => {
    expect(ids()).toEqual(["a", "b", "c"]);
    expect(ids("gone")).toEqual(["a", "b", "c"]);
  });

  it("leaves the given list alone", () => {
    putFirst(items, "b");
    expect(items.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });
});
