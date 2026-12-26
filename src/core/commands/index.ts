import type { MessageKey } from "../i18n";

export interface Command {
  id: string;
  title: MessageKey;
  run: () => void;
  /** Absent for a command that always applies. */
  when?: () => boolean;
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
  const applies = (command: Command) => command.when?.() !== false;
  return {
    get,
    list: () => [...byId.values()],
    available: () => [...byId.values()].filter(applies),
    execute(id: string) {
      const command = get(id);
      if (applies(command)) command.run();
    },
  };
}
