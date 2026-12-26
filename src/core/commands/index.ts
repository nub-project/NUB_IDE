import type { MessageKey } from "../i18n";

export interface Command {
  id: string;
  title: MessageKey;
  run: () => void;
}

export function createCommandRegistry(commands: Command[]) {
  const byId = new Map<string, Command>();
  for (const command of commands) {
    if (byId.has(command.id)) throw new Error(`duplicate command: ${command.id}`);
    byId.set(command.id, command);
  }
  function get(id: string): Command {
    const command = byId.get(id);
    if (!command) throw new Error(`unknown command: ${id}`);
    return command;
  }
  return { get, list: () => [...byId.values()], execute: (id: string) => get(id).run() };
}
