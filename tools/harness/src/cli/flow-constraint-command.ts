// The `flow constraint` command: the owner decision, slot, PR and proof-to-activation waits, each resolved and open, the largest, the send-back share and host load, and the WIP per product and shape stage against its flow limits. Read-only. It sits beside `flow report`, which it leaves alone.
// oxlint-disable import/max-dependencies -- the command reads the ledger, the proofs, the limit reads and the cost settings, and prints each figure's lines: one module each (#2169)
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

/** One wait as printed. The text and the JSON read the same figures. */
interface PrintedRow {
  wait: WaitName;
  environment?: string;
  resolved: PrintedSpan[];
  open: PrintedSpan[];
  resolvedSeconds: number;
  openSeconds: number;
  totalSeconds: number;
}

/** The documented `--json` shape of `flow constraint`. */
interface Printed {
  asOf: string;
  window: { from: string; to: string };
  rows: PrintedRow[];
  largest: {
    wait: WaitName;
    environment?: string;
    totalSeconds: number;
  } | null;
  /** The WIP against its flow limits, as of the as-of time: the approved and dark figures, and the lane figures. */
  limits: FlowLimits;
  /** The open pull requests per product, and per shape stage, as of the as-of time (ADR 0192; #2171). */
  wip: WipGroups;
  /** The send-backs per merged change over the window, with the trailing days before it. */
  sendBacksPerMergedChange: ConstraintShares["sendBacksPerMergedChange"];
  /** The load by live-session count over the window, against the trailing days. */
  hostPressure: ConstraintShares["hostPressure"];
  /** The hours from opening to merge, and the open pull requests by age, as of the window's end. */
  prWait: PrWait;
  /** Ledger lines that were not valid events and were left out. */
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

/** The figures of one constraint, as printed: the same for the text and the JSON. */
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

/** "none", or the span count and the waited hours. */
function summaryOf(spans: PrintedSpan[], seconds: number): string {
  return spans.length === 0
    ? "none"
    : `${spans.length} span${spans.length === 1 ? "" : "s"}, ${hours(seconds)}`;
}

/** A wait's line, then one line per span: resolved spans first, then the open one. */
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

/** The human report: the owner decision and slot waits, the PR wait, the proof waits per environment, then the largest. */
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

/** The three waits and the largest, read from the ledger and the idea records; writes nothing. */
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
