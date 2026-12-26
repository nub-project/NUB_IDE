import { t } from "../i18n";
import type { ServerHost } from "../lsp";

// As in the manifest.
export interface RunnerSpec {
  language: string;
  command: string;
  args?: string[];
  pathSetting?: string;
}

export interface Program {
  path: string;
  args: string[];
}

export function runnerFor(runners: RunnerSpec[], language: string): RunnerSpec | undefined {
  return runners.find((runner) => runner.language === language);
}

/** What runs `file`, or why nothing can. */
export async function prepareRun(
  find: ServerHost["find"],
  runner: RunnerSpec,
  file: string,
  settings: Record<string, unknown>,
): Promise<Program | { problem: string }> {
  const { command, args = [], pathSetting } = runner;
  const value = pathSetting === undefined ? undefined : settings[pathSetting];
  const configured = typeof value === "string" && value.trim() ? value.trim() : undefined;
  const found = await find(command, configured, undefined);
  if (!found) {
    const name = configured ?? command;
    return {
      problem: pathSetting
        ? t("run.notFoundSetting", { name, setting: pathSetting })
        : t("run.notFound", { name }),
    };
  }
  // By a function: a path may hold `$&`, which a replacement string would expand.
  return { path: found.path, args: args.map((arg) => arg.replaceAll("${file}", () => file)) };
}
