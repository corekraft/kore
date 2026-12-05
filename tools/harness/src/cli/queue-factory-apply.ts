import { factoryShare, type FactoryShare } from "../goal/index.js";
import type { Ledger, LedgerEvent } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openLedger } from "./ledger-commands.js";
import { QueueError } from "./queue-error.js";

const URGENT_LABELS = ["bug", "tier:0"];

export interface Budgeted<T> {
  readonly kept: T[];
  readonly refused: number[];
}

const isFactory = (number: number, labels: readonly string[]): boolean =>
  factoryShare([{ number, labels }]).factory === 1;

const isUrgent = (labels: readonly string[]): boolean =>
  URGENT_LABELS.every((label) => labels.includes(label));

const isBudgeted = (number: number, labels: readonly string[]): boolean =>
  isFactory(number, labels) && !isUrgent(labels);

export function applyFactoryBudget<T extends { readonly number: number }>(
  ready: readonly T[],
  labels: ReadonlyMap<number, readonly string[]>,
  { share, limit }: FactoryShare,
): Budgeted<T> {
  const atLimit = share !== null && share >= limit;
  const refuses = ({ number }: T) =>
    atLimit && isBudgeted(number, labels.get(number) ?? []);
  return {
    kept: ready.filter((item) => !refuses(item)),
    refused: ready.filter(refuses).map(({ number }) => number),
  };
}

export function criticalFirst<T extends { readonly number: number }>(
  ready: readonly T[],
  labels: ReadonlyMap<number, readonly string[]>,
  critical: ReadonlySet<number>,
): T[] {
  const ownOf = (number: number) => labels.get(number) ?? [];
  const isCritical = ({ number }: T) =>
    critical.has(number) && !isFactory(number, ownOf(number));
  const last = ready.map(isCritical).lastIndexOf(true);
  if (last === -1) {
    return [...ready];
  }
  const moved = ready
    .slice(0, last)
    .filter(({ number }) => isBudgeted(number, ownOf(number)));
  const stay = ready.filter(
    (item, index) =>
      index >= last || !isBudgeted(item.number, ownOf(item.number)),
  );
  const pivot = stay.findIndex(({ number }) => number === ready[last]?.number);
  return [...stay.slice(0, pivot + 1), ...moved, ...stay.slice(pivot + 1)];
}

const FACTORY = "factory-budget";

interface Recorded {
  readonly mode: string;
  readonly refused: readonly number[];
}

function windowOf(events: readonly LedgerEvent[]): string {
  return (
    events
      .filter((e) => e.kind === "session.launch" && e.role === "writer")
      .at(-1)?.id ?? "start"
  );
}

function newestFor(
  events: readonly LedgerEvent[],
  ticket: number,
): LedgerEvent | undefined {
  return events
    .filter(
      (e) =>
        (e.kind === "guard.audit" || e.kind === "guard.pass") &&
        e.label === FACTORY &&
        e.number === ticket,
    )
    .at(-1);
}

async function write(ledger: Ledger, event: object): Promise<void> {
  const result = await ledger.record(event);
  if (!result.ok) {
    throw new QueueError(
      `The factory budget was read, but its ledger event was rejected: ${result.message} Fix the ledger, then rerun \`harness queue lanes-ready\`.`,
    );
  }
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
  const events = (await ledger.list({})).events;
  const window = windowOf(events);
  for (const ticket of budget.refused) {
    const id = `factory-budget:${ticket}:${window}`;
    if (newestFor(events, ticket)?.id !== id) {
      await write(ledger, {
        source: "terminal",
        kind: "guard.audit",
        occurredAt,
        label: FACTORY,
        number: ticket,
        id,
      });
    }
  }
  for (const { number } of ready) {
    if (
      !budget.refused.includes(number) &&
      newestFor(events, number)?.kind !== "guard.pass"
    ) {
      await write(ledger, {
        source: "terminal",
        kind: "guard.pass",
        occurredAt,
        label: FACTORY,
        number,
      });
    }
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
