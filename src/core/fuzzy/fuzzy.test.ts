import { describe, expect, it } from "vitest";
import { match, rank, segments } from ".";

const ranked = (query: string, texts: string[]) =>
  rank(query, texts, (text) => text, 10).map(({ item }) => item);

describe("fuzzy search", () => {
  it("finds characters in order, in any letter case", () => {
    expect(match("mrs", "src/Main.rs")?.positions).toEqual([4, 9, 10]);
    expect(match("zz", "src/main.rs")).toBeUndefined();
    expect(match("sm", "ms")).toBeUndefined();
    expect(match("ФАЙЛ", "мій файл.txt")?.positions).toEqual([4, 5, 6, 7]);
  });

  it("ignores spaces and takes either path separator", () => {
    expect(match("src main", "src\\main.rs")).toBeDefined();
    expect(match("src/ma", "src\\main.rs")).toBeDefined();
    expect(match("src\\ma", "src/main.rs")).toBeDefined();
  });

  it("prefers word starts and runs over scattered characters", () => {
    expect(match("ab", "xaxb_ab")?.positions).toEqual([5, 6]);
    expect(match("se", "saveEditor")?.positions).toEqual([0, 4]);
  });

  it("prefers a contiguous word over later word starts", () => {
    expect(match("tabs", "Tabs.svelte")?.positions).toEqual([0, 1, 2, 3]);
    expect(ranked("tabs", ["t_a_b_s.ts", "tabs.ts"])).toEqual(["tabs.ts", "t_a_b_s.ts"]);
  });

  it("ranks the file name above its folders, then the shorter path", () => {
    expect(ranked("tab", ["tabs/index.ts", "src/ui/Tabs.svelte", "a/b/Tabs.svelte"])).toEqual([
      "a/b/Tabs.svelte",
      "src/ui/Tabs.svelte",
      "tabs/index.ts",
    ]);
  });

  it("keeps the order of everything for an empty query", () => {
    expect(ranked(" ", ["b", "a"])).toEqual(["b", "a"]);
  });

  it("splits a part of the text around the matched characters", () => {
    expect(segments("src/main", [4, 5], 4)).toEqual([
      { text: "ma", hit: true },
      { text: "in", hit: false },
    ]);
  });
});
