// The `proof slots` command: prints the kore-vps bring-up order of the rehearsed flags. Read-only; it reads GitHub, bd, the ranking, the capability records and the rehearsal records, and writes nothing (plan 18, Step 3; ADR 0194).
import { planSlots, ProofError, type SlotPlan } from "../proof/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { QueueError } from "./queue-error.js";
import { proofSlotsHelp } from "./proof-slots-help.js";
import { gatherSlots } from "./proof-slots-gather.js";

/** The errors a read refuses with, each naming its fix (the gather turns the planner's own refusals into ProofError); any other error is a bug and is rethrown. */
const REFUSALS: readonly (new (message?: string) => Error)[] = [
  ProofError,
  QueueError,
];

function refused(error: unknown): error is Error {
  return REFUSALS.some((kind) => error instanceof kind);
}

/** One bring-up's line: its position and its flags, with the one-at-a-time re-run order when it shares a bring-up. */
function lineOf(position: number, flags: readonly string[]): string {
  const names = flags.join(", ");
  return flags.length === 1
    ? `${position}. ${names}`
    : `${position}. ${names} (shared bring-up; if it fails, re-run one at a time in this order: ${names})`;
}

function textOf(plan: SlotPlan): string {
  const lines =
    plan.bringUps.length === 0
      ? [
          "No flag takes a slot: none has a passing rehearsal at its current head.",
        ]
      : [
          "kore-vps bring-up order:",
          ...plan.bringUps.map((up, index) => lineOf(index + 1, up.flags)),
        ];
  if (plan.excluded.length > 0) {
    lines.push(
      "Not in a slot:",
      ...plan.excluded.map(({ flag, reason }) => `  ${flag}: ${reason}`),
    );
  }
  return `${lines.join("\n")}\n`;
}

function jsonOf(plan: SlotPlan): string {
  return `${JSON.stringify({
    bringUps: plan.bringUps.map((up) => ({
      flags: up.flags,
      shared: up.flags.length > 1,
    })),
    excluded: plan.excluded,
  })}\n`;
}

/** Reads the candidates, plans the order and prints it. Exits 0 once the order is read, even when no flag takes a slot; 1 when a read refuses, with the fix. */
export async function proofSlotsRun(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const root = await deps.root();
    const plan = planSlots(await gatherSlots(context, root));
    deps.stdout(json ? jsonOf(plan) : textOf(plan));
    return 0;
  } catch (error) {
    if (!refused(error)) {
      throw error;
    }
    deps.stderr(
      `${json ? `${JSON.stringify({ error: error.message })}\n` : ""}${error.message}\n`,
    );
    return 1;
  }
}

export const proofSlotsCommand: Command = {
  summary:
    "Prints the kore-vps bring-up order of the rehearsed flags: a flag qualifies only with a passing rehearsal at its current head, flags go in lanes-ready order, and only flags whose chains and rendered objects are disjoint share a bring-up. Read-only.",
  help: proofSlotsHelp,
  run: proofSlotsRun,
};
