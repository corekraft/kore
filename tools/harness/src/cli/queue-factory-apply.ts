import type { Ledger } from "../ledger/index.js";
import {
  applyFactoryBudget,
  isBudgeted,
  isFactory,
  recordFactoryVerdicts,
  type Budgeted,
  type FactoryVerdict,
} from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openLedger } from "./ledger-commands.js";
import { QueueError } from "./queue-error.js";

export { applyFactoryBudget, type Budgeted };

export function criticalFirst<T extends { readonly number: number }>(
  ready: readonly T[],
  labels: ReadonlyMap<number, readonly string[]>,
  critical: ReadonlySet<number>,
): T[] {
  const ownOf = (number: number) => labels.get(number) ?? [];
  const isCritical = ({ number }: T) =>
    critical.has(number) && !isFactory(ownOf(number));
  const last = ready.map(isCritical).lastIndexOf(true);
  if (last === -1) {
    return [...ready];
  }
  const moved = ready
    .slice(0, last)
    .filter(({ number }) => isBudgeted(ownOf(number)));
  const stay = ready.filter(
    (item, index) => index >= last || !isBudgeted(ownOf(item.number)),
  );
  const pivot = stay.findIndex(({ number }) => number === ready[last]?.number);
  return [...stay.slice(0, pivot + 1), ...moved, ...stay.slice(pivot + 1)];
}

interface Recorded {
  readonly mode: string;
  readonly refused: readonly number[];
}

export async function recordFactoryBudget(
  ledger: Ledger,
  occurredAt: string,
  budget: Recorded,
  ready: readonly { readonly number: number }[],
): Promise<void> {
  if (budget.mode !== "audit") {
    return;
  }
  const verdicts: FactoryVerdict[] = [
    ...budget.refused.map((ticket) => ({
      ticket,
      outcome: "refused" as const,
    })),
    ...ready
      .filter(({ number }) => !budget.refused.includes(number))
      .map(({ number }) => ({ ticket: number, outcome: "kept" as const })),
  ];
  const rejected = await recordFactoryVerdicts(
    ledger,
    occurredAt,
    verdicts,
    "queue",
  );
  if (rejected !== undefined) {
    throw new QueueError(
      `The factory budget was read, but its ledger event was rejected: ${rejected} Fix the ledger, then rerun \`harness queue lanes-ready <lane> --record\`.`,
    );
  }
}

export async function recordFactoryBudgetFor(
  context: CommandContext,
  budget: Recorded,
  ready: readonly { readonly number: number }[],
): Promise<void> {
  const opened = await openLedger(context);
  if ("error" in opened) {
    throw new QueueError(opened.error);
  }
  await recordFactoryBudget(
    opened.ledger,
    context.deps.clock.now().toISOString(),
    budget,
    ready,
  );
}
