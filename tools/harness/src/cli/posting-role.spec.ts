import { describe, expect, it } from "vitest";
import type { Command } from "../runtime/index.js";
import { decisionCommands } from "./decision-commands.js";
import { guardrailLedgerCommands } from "./guardrail-request-commands.js";
import { approveCommands } from "./judge-approve-command.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { queueCommand } from "./judge-queue-command.js";
import { outcomeCommands } from "./outcome-commands.js";
import { prCommands } from "./pr-commands.js";
import { reviewCommands } from "./review-commands.js";

const POSTING: [string, Command | undefined][] = [
  ["judge send-back", mergeCommands["send-back"]],
  ["judge approve", approveCommands["approve"]],
  ["judge queue", queueCommand],
  ["guardrail request", guardrailLedgerCommands["request"]],
  ["decision make", decisionCommands["make"]],
  ["outcome record", outcomeCommands["record"]],
  ["pr open", prCommands["open"]],
  ["review post", reviewCommands["post"]],
];

describe.each(POSTING)("harness %s", (_name, command) => {
  it("declares no --role flag, so a role cannot be supplied by hand", () => {
    expect(command).toBeDefined();
    expect(Object.keys(command?.options ?? {})).not.toContain("role");
  });
});
