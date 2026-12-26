import { describe, expect, it, vi } from "vitest";
import { prepareRun, runnerFor, type RunnerSpec } from ".";

const runner: RunnerSpec = {
  language: "toy",
  command: "toyc",
  args: ["run", "${file}", "--from=${file}"],
  pathSetting: "toy.path",
};

const found = () => vi.fn(async () => ({ path: "/bin/toyc", output: null }));

describe("runners", () => {
  it("has a runner only for a language that declares one", () => {
    expect(runnerFor([runner], "toy")).toBe(runner);
    expect(runnerFor([runner], "plaintext")).toBeUndefined();
  });

  it("puts the file into the arguments as it is", async () => {
    const file = "C:\\a folder\\$& $$ ${file}.toy";
    expect(await prepareRun(found(), runner, file, {})).toEqual({
      path: "/bin/toyc",
      args: ["run", file, `--from=${file}`],
    });
  });

  it("looks for the configured program first", async () => {
    const find = found();
    await prepareRun(find, runner, "a.toy", { "toy.path": " /opt/toyc " });
    await prepareRun(find, runner, "a.toy", { "toy.path": "  " });
    expect(find.mock.calls).toEqual([
      ["toyc", "/opt/toyc", undefined],
      ["toyc", undefined, undefined],
    ]);
  });

  it("names the program and the setting when there is nothing to run", async () => {
    const none = async () => null;
    const result = await prepareRun(none, runner, "a.toy", {});
    expect(result).toEqual({ problem: expect.stringContaining("toy.path") });
    expect(result).toEqual({ problem: expect.stringContaining("toyc") });
  });
});
