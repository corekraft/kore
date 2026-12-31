import type { Command, CommandContext } from "../runtime/index.js";
import { sessionCommands } from "../session/index.js";
import { ticketTakeGate } from "./pr-from-result-ticket-gate.js";

const TICKET = /^#?([1-9]\d{0,8})$/;

function ticketIdeaOf(options: CommandContext["options"]): string | undefined {
  const role = options["role"];
  const idea = options["idea"];
  if (role !== "writer" || typeof idea !== "string") {
    return undefined;
  }
  const match = TICKET.exec(idea);
  return match === null ? undefined : `#${match[1]}`;
}

export function gatedSpawnCommand(command: Command): Command {
  return {
    ...command,
    async run(context) {
      const idea = ticketIdeaOf(context.options);
      if (idea !== undefined) {
        const refusal = await ticketTakeGate(context.deps, "writer", idea);
        if (refusal !== undefined) {
          const prefix = context.json
            ? `${JSON.stringify({ error: refusal })}\n`
            : "";
          context.deps.stderr(`${prefix}${refusal}\n`);
          return 1;
        }
      }
      return await command.run(context);
    },
  };
}

export function gatedSessionCommands(
  shareOf: Parameters<typeof sessionCommands>[0],
): Record<string, Command> {
  const commands = sessionCommands(shareOf);
  const spawn = commands["spawn"];
  return spawn === undefined
    ? commands
    : { ...commands, spawn: gatedSpawnCommand(spawn) };
}
