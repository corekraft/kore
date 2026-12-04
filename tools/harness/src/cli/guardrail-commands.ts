import type { Command } from "../runtime/index.js";
import { guardrailReplay } from "./guardrail-replay-commands.js";
import { promote } from "./guardrail-promote-commands.js";
import { guardrailLedgerCommands } from "./guardrail-request-commands.js";

export const guardrailCliCommands: Record<string, Command> = {
  ...guardrailLedgerCommands,
  replay: guardrailReplay,
  promote,
};
