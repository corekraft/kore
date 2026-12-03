import {
  constraintOf,
  constraintWindowOf,
  type Constraint,
  type ConstraintShares,
  type FlowLimits,
  type PrWait,
  type Span,
  type WaitName,
  type WaitRow,
  type WipGroups,
} from "../flow/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { loadCost } from "./flow-commands.js";
import { parseWindowFlags } from "./flow-commands-flags.js";
import { constraintHelp } from "./flow-constraint-help.js";
import { limitReadsOf } from "./flow-constraint-limit-reads.js";
import { limitLines } from "./flow-constraint-limits-text.js";
import { prWaitPullsOf } from "./flow-constraint-pr-wait-reads.js";
import { prWaitLines } from "./flow-constraint-pr-wait-text.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { shareLines } from "./flow-constraint-shares-text.js";
import { openLedger } from "./ledger-commands.js";

interface PrintedSpan {
  from: string;
  to: string;
  seconds: number;
}

interface PrintedRow {
  wait: WaitName;
  environment?: string;
  resolved: PrintedSpan[];
  open: PrintedSpan[];
  resolvedSeconds: number;
  openSeconds: number;
  totalSeconds: number;
}

interface Printed {
  asOf: string;
  window: { from: string; to: string };
  rows: PrintedRow[];
  largest: {
    wait: WaitName;
    environment?: string;
    totalSeconds: number;
  } | null;
  limits: FlowLimits;
  wip: WipGroups;
  sendBacksPerMergedChange: ConstraintShares["sendBacksPerMergedChange"];
  hostPressure: ConstraintShares["hostPressure"];
  prWait: PrWait;
  skippedLines: number;
}

interface Flags {
  asOf: Date;
  since?: Date;
  until?: Date;
}

type Parsed = Flags | { error: string };

function parseFlags({ options, deps }: CommandContext): Parsed {
  const times = parseWindowFlags(options);
  if ("error" in times) {
    return times;
  }
  return {
    asOf: times.asOf ?? deps.clock.now(),
    ...(times.since === undefined ? {} : { since: times.since }),
    ...(times.until === undefined ? {} : { until: times.until }),
  };
}

const iso = (ms: number) => new Date(ms).toISOString();

function spanOf([from, to]: Span): PrintedSpan {
  return { from: iso(from), to: iso(to), seconds: (to - from) / 1000 };
}

function printedRow(row: WaitRow): PrintedRow {
  return {
    wait: row.wait,
    ...(row.environment === undefined ? {} : { environment: row.environment }),
    resolved: row.resolved.map(spanOf),
    open: row.open.map(spanOf),
    resolvedSeconds: row.resolvedSeconds,
    openSeconds: row.openSeconds,
    totalSeconds: row.totalSeconds,
  };
}

function printedOf(constraint: Constraint): Omit<Printed, "skippedLines"> {
  const largest = constraint.largest;
  return {
    limits: constraint.limits,
    wip: constraint.wip,
    sendBacksPerMergedChange: constraint.sendBacksPerMergedChange,
    hostPressure: constraint.hostPressure,
    prWait: constraint.prWait,
    asOf: iso(constraint.asOf.getTime()),
    window: {
      from: iso(constraint.window[0]),
      to: iso(constraint.window[1]),
    },
    rows: constraint.rows.map(printedRow),
    largest:
      largest === null
        ? null
        : {
            wait: largest.wait,
            ...(largest.environment === undefined
              ? {}
              : { environment: largest.environment }),
            totalSeconds: largest.totalSeconds,
          },
  };
}

const LABEL: Record<WaitName, string> = {
  "owner-decision": "Owner decision wait",
  slot: "Slot wait",
  "pr-wait": "PR wait",
  "proof-activation": "Proof to activation",
};

const labelOf = (row: { wait: WaitName; environment?: string }) =>
  row.environment === undefined
    ? LABEL[row.wait]
    : `${LABEL[row.wait]} (${row.environment})`;

const hours = (seconds: number) => `${(seconds / 3600).toFixed(1)} h`;

function summaryOf(spans: PrintedSpan[], seconds: number): string {
  return spans.length === 0
    ? "none"
    : `${spans.length} span${spans.length === 1 ? "" : "s"}, ${hours(seconds)}`;
}

function rowLines(row: PrintedRow): string[] {
  return [
    `${labelOf(row)}: resolved ${summaryOf(row.resolved, row.resolvedSeconds)}; open ${summaryOf(row.open, row.openSeconds)}`,
    ...row.resolved.map(
      (span) => `  resolved ${span.from} to ${span.to}, ${hours(span.seconds)}`,
    ),
    ...row.open.map(
      (span) => `  open ${span.from} to ${span.to}, ${hours(span.seconds)}`,
    ),
  ];
}

function text(printed: Printed): string {
  const fixed = printed.rows.filter(
    (row) => row.wait !== "proof-activation" && row.wait !== "pr-wait",
  );
  const proofs = printed.rows.filter((row) => row.wait === "proof-activation");
  const largest = printed.largest;
  const lines = [
    `Flow constraint as of ${printed.asOf}, covering ${printed.window.from} to ${printed.window.to}`,
    ...fixed.flatMap(rowLines),
    ...prWaitLines(printed.prWait),
    ...(proofs.length === 0
      ? ["Proof to activation: no proof recorded in this range"]
      : proofs.flatMap(rowLines)),
    largest === null
      ? "Largest wait: none; nothing waited in this range"
      : `Largest wait: ${labelOf(largest)}, ${hours(largest.totalSeconds)}`,
    ...shareLines(printed),
    ...limitLines(printed.limits, printed.wip),
  ];
  if (printed.skippedLines > 0) {
    lines.push(`skipped ${printed.skippedLines} malformed ledger line(s)`);
  }
  return `${lines.join("\n")}\n`;
}

export const constraint: Command = {
  help: constraintHelp,
  summary:
    "print the owner decision, slot, PR and proof-to-activation waits, resolved and open, and name the largest; writes nothing",
  options: {
    "as-of": "string",
    since: "string",
    until: "string",
    ledger: "string",
    "chart-lock": "string",
  },
  async run(context) {
    const flags = parseFlags(context);
    const { deps, json } = context;
    const fail = (message: string, code: number) => {
      deps.stderr(
        json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
      );
      return code;
    };
    if ("error" in flags) {
      return fail(flags.error, 2);
    }
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(opened.error, 1);
    }
    const proofs = await verificationProofs(context);
    if ("error" in proofs) {
      return fail(proofs.error, 1);
    }
    const reads = await limitReadsOf(context, flags.asOf);
    if ("error" in reads) {
      return fail(reads.error, 1);
    }
    const cost = await loadCost(context);
    if ("error" in cost) {
      return fail(cost.error, 1);
    }
    const { events, skipped } = await opened.ledger.list({});
    const prs = await prWaitPullsOf(
      context,
      constraintWindowOf({ events, proofs, ...flags }),
    );
    if ("error" in prs) {
      return fail(prs.error, 1);
    }
    const printed: Printed = {
      ...printedOf(
        constraintOf({
          events,
          proofs,
          pulls: reads.pulls,
          flags: reads.flags,
          cost: cost.cost,
          prs,
          ...flags,
        }),
      ),
      skippedLines: skipped,
    };
    deps.stdout(json ? `${JSON.stringify(printed)}\n` : text(printed));
    return 0;
  },
};
