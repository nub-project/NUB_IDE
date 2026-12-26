import { t, type MessageKey } from "../i18n";

export interface Command {
  id: string;
  /** A key of the catalogue, or the text an extension gave. */
  title: MessageKey | { text: string };
  run: () => void;
  /** Absent for a command that always applies. */
  when?: () => boolean;
}

export const titleOf = ({ title }: Command): string =>
  typeof title === "string" ? t(title) : title.text;

export function createCommandRegistry(commands: Command[]) {
  const byId = new Map<string, Command>();
  for (const command of commands) {
    if (byId.has(command.id)) throw new Error(`duplicate command: ${command.id}`);
    byId.set(command.id, command);
  }
  let contributed = new Map<string, Command>();
  const find = (id: string) => byId.get(id) ?? contributed.get(id);
  const list = () => [...byId.values(), ...contributed.values()];
  function get(id: string): Command {
    const command = find(id);
    if (!command) throw new Error(`unknown command: ${id}`);
    return command;
  }
  const applies = (command: Command) => command.when?.() !== false;
  return {
    get,
    list,
    available: () => list().filter(applies),
    /** Whether the editor itself has the command. */
    isOwn: (id: string) => byId.has(id),
    /** Replaces what extensions added before; an id of the editor's own is left to it. */
    contribute(next: Command[]) {
      contributed = new Map(
        next.filter(({ id }) => !byId.has(id)).map((command) => [command.id, command]),
      );
    },
    execute(id: string) {
      const command = get(id);
      if (applies(command)) command.run();
    },
  };
}
