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

  it("rejects unknown and duplicate ids", () => {
    expect(() => createCommandRegistry([]).execute("a")).toThrow("unknown command");
    expect(() => createCommandRegistry([command, command])).toThrow("duplicate command");
  });
});
