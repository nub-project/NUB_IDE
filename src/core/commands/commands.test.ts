import { describe, expect, it, vi } from "vitest";
import { createCommandRegistry } from ".";

const command = { id: "a", title: "app.name" as const, run: vi.fn() };

describe("command registry", () => {
  it("runs a command by id", () => {
    createCommandRegistry([command]).execute("a");
    expect(command.run).toHaveBeenCalledOnce();
  });

  it("lists commands in the order given", () => {
    const other = { ...command, id: "b" };
    expect(createCommandRegistry([command, other]).list()).toEqual([command, other]);
  });

  it("offers and runs a command only while it applies", () => {
    let applies = false;
    const conditional = { ...command, id: "c", run: vi.fn(), when: () => applies };
    const registry = createCommandRegistry([conditional]);
    registry.execute("c");
    expect([registry.available(), conditional.run.mock.calls.length]).toEqual([[], 0]);
    applies = true;
    registry.execute("c");
    expect([registry.available(), conditional.run.mock.calls.length]).toEqual([[conditional], 1]);
  });

  it("rejects unknown and duplicate ids", () => {
    expect(() => createCommandRegistry([]).execute("a")).toThrow("unknown command");
    expect(() => createCommandRegistry([command, command])).toThrow("duplicate command");
  });
});
