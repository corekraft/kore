// The `flow ladder` command: each capability's rung as of now, its climbs and falls per week, overall and per product, the declared two-way door share by week of merge (#2187), the mismatches between its hand-written status and its rung, and the problems that keep an item off every rung. Read-only; it writes nothing. It sits beside `flow constraint`, which it leaves alone.
import {
  STARTING_POSITION,
  ladderReport,
  twoWayDoorShare,
  type DefaultShare,
  type FirstLive,
  type LadderCapability,
  type LadderReport,
  type LadderWeek,
  type RungCount,
  type TwoWayDoorShare,
} from "../flow/index.js";
import type { Finding } from "../kb/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { ladderHelp } from "./flow-ladder-help.js";
import { readLadder } from "./flow-ladder-facts.js";
import { REVERTS_FROM, readTwoWayDoors } from "./flow-ladder-two-way.js";
import { twoWayLines } from "./flow-ladder-two-way-print.js";
import {
  defaultShareLines,
  readDefaultShare,
} from "./flow-ladder-default-share.js";

/** One capability as printed: the rung it reaches now, and whether its status matches it. */
interface PrintedCapability {
  id: string;
  domain: string;
  file: string;
  status: string;
  rung: string | null;
  mismatch: boolean;
  products: string[];
}

/** One problem as printed: a listed item that counts toward no rung, or a document line the kb reader rejected. */
interface PrintedProblem {
  capability?: string;
  item?: number;
  message: string;
}

/** The documented `--json` shape of `flow ladder`. */
interface Printed {
  asOf: string;
  startingPosition: string;
  capabilities: PrintedCapability[];
  climbs: {
    overall: RungCount;
    byProduct: Record<string, RungCount>;
    weeks: LadderWeek[];
  };
  mismatches: PrintedCapability[];
  problems: PrintedProblem[];
  /** The time to first live capability of ship-an-app: the whole days from the merge of #2130, with no target. */
  firstLive: FirstLive;
  /** The share of merged changes that declared a two-way door, by week of merge; declared from each PR body, never a checker's verdict. */
  twoWayDoors: TwoWayDoorShare;
  /** The share of decisions closed by default, by week of the default, with the reverted and the audit would-defaults counted apart (#2189). */
  defaultShare: DefaultShare;
  /** What the counts do not measure. Always stated, so a zero is never read as none happened. */
  notMeasured: string[];
  /** Ledger lines that were not valid events and were left out. */
  skippedLines: number;
}

const NOT_MEASURED = [
  "falls from a flag turned off: the ledger has no flag-off event, so a flag turned off by hand is not counted as a fall",
  `reverts that landed before ${REVERTS_FROM}: main's commits are read from then, so a revert of a two-way door before it is not counted`,
];

/** Measured only with decision-supersedes on, where a superseding decision reverts its default (#2777); off, it is stated. */
const SUPERSEDING_NOT_MEASURED =
  "superseding decisions: a default that a later decision supersedes is not counted as reverted, since the supersedes link is not read until #2777";

/** The not-measured lines: main's, with the superseding line while decision-supersedes is off. */
const notMeasuredOf = (supersedes: boolean): string[] =>
  supersedes ? NOT_MEASURED : [...NOT_MEASURED, SUPERSEDING_NOT_MEASURED];

const capabilityOf = (capability: LadderCapability): PrintedCapability => ({
  id: capability.id,
  domain: capability.domain,
  file: capability.file,
  status: capability.status,
  rung: capability.rung ?? null,
  mismatch: capability.mismatch,
  products: capability.products,
});

/** A kb finding as a line, the way the knowledge check prints it: where, what, and the fix. */
const findingLine = (finding: Finding): PrintedProblem => ({
  message: `${finding.file}:${finding.line}: ${finding.message}; ${finding.fix}`,
});

/** The figures of one ladder, as printed: the same for the text and the JSON. */
function printedOf(
  report: LadderReport,
  asOf: Date,
  findings: readonly Finding[],
  skippedLines: number,
  shares: {
    twoWayDoors: TwoWayDoorShare;
    defaultShare: DefaultShare;
    supersedes: boolean;
  },
): Printed {
  const capabilities = report.capabilities.map(capabilityOf);
  return {
    asOf: asOf.toISOString(),
    startingPosition: STARTING_POSITION.toISOString(),
    capabilities,
    climbs: {
      overall: report.climbs.overall,
      byProduct: report.climbs.byProduct,
      weeks: report.climbs.weeks,
    },
    mismatches: capabilities.filter((capability) => capability.mismatch),
    problems: [
      ...findings.map(findingLine),
      ...report.problems.map((problem) => ({
        capability: problem.capability,
        item: problem.item,
        message: problem.message,
      })),
    ],
    firstLive: report.firstLive,
    twoWayDoors: shares.twoWayDoors,
    defaultShare: shares.defaultShare,
    notMeasured: notMeasuredOf(shares.supersedes),
    skippedLines,
  };
}

const rungCountLine = (count: RungCount) =>
  `climbs ${count.climbs}, falls ${count.falls}`;

/** One capability's line: its rung, its status, and whether they match. */
const capabilityLine = (capability: PrintedCapability) =>
  `  ${capability.id} (${capability.domain}): rung ${capability.rung ?? "none"}, status ${capability.status}, ${capability.mismatch ? "MISMATCH" : "matches"}`;

/** The days in words: one day, or days. */
const dayCount = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

/** The time to first live line: the first live capability and its date, or the running count while none is live. */
const firstLiveLine = (first: FirstLive) =>
  first.live
    ? `Time to first live capability, ${first.product}: ${dayCount(first.days)} from ${first.from}, reached by ${first.capability} on ${first.liveAt}`
    : `Time to first live capability, ${first.product}: none live yet; ${dayCount(first.days)} so far, counted from ${first.from}`;

/** One week's line: the overall climbs and falls, then each product that moved. */
function weekLine(week: LadderWeek): string {
  const products = Object.entries(week.byProduct).map(
    ([product, count]) => `${product}: ${rungCountLine(count)}`,
  );
  return `  ${week.week}: ${rungCountLine(week.overall)}${products.length === 0 ? "" : `; ${products.join("; ")}`}`;
}

/** The human report: the capabilities, the climbs and falls apart, the weeks, the mismatches, the problems, then what is not measured. */
function text(printed: Printed, supersedes: boolean): string {
  const { climbs } = printed;
  const lines = [
    `Capability ladder as of ${printed.asOf}; climbs count from the rungs held at ${printed.startingPosition}`,
    ...(printed.capabilities.length === 0
      ? ["Capabilities: none listed in any CAPABILITIES.md"]
      : ["Capabilities:", ...printed.capabilities.map(capabilityLine)]),
    firstLiveLine(printed.firstLive),
    `Climbs and falls, never netted: ${rungCountLine(climbs.overall)}`,
    ...Object.entries(climbs.byProduct).map(
      ([product, count]) => `  ${product}: ${rungCountLine(count)}`,
    ),
    ...(climbs.weeks.length === 0
      ? ["Weeks: no rung moved after the starting position"]
      : ["Weeks:", ...climbs.weeks.map(weekLine)]),
    ...twoWayLines(printed.twoWayDoors),
    ...defaultShareLines(printed.defaultShare, supersedes),
    ...(printed.mismatches.length === 0
      ? ["Mismatches: none"]
      : [
          "Mismatches:",
          ...printed.mismatches.map(
            (capability) =>
              `  ${capability.id}: status ${capability.status}, computed rung ${capability.rung ?? "none"}`,
          ),
        ]),
    ...(printed.problems.length === 0
      ? ["Problems: none"]
      : [
          "Problems:",
          ...printed.problems.map((problem) =>
            problem.capability === undefined
              ? `  ${problem.message}`
              : `  ${problem.capability}: ${problem.message}`,
          ),
        ]),
    "Not measured:",
    ...printed.notMeasured.map((limit) => `  ${limit}`),
  ];
  if (printed.skippedLines > 0) {
    lines.push(`skipped ${printed.skippedLines} malformed ledger line(s)`);
  }
  return `${lines.join("\n")}\n`;
}

/** The capability ladder, read from the documents, GitHub, the ledger and the proofs; writes nothing. */
export const ladder: Command = {
  help: ladderHelp,
  summary:
    "print each capability's rung, its climbs and falls per week overall and per product, the declared two-way door share and the default share by week, and the mismatches and problems; writes nothing",
  options: {
    ledger: "string",
    "chart-lock": "string",
  },
  async run(context: CommandContext) {
    const { deps, json } = context;
    const fail = (message: string, code: number) => {
      deps.stderr(
        json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
      );
      return code;
    };
    const read = await readLadder(context);
    if ("error" in read) {
      return fail(read.error, 1);
    }
    const asOf = deps.clock.now();
    const report = ladderReport(
      {
        capabilities: read.capabilities,
        items: read.items,
        reverts: read.reverts,
        reopens: read.reopens,
        closes: read.closes,
        adrs: read.adrs,
        proofs: read.proofs,
        activations: read.activations,
      },
      asOf,
    );
    const two = await readTwoWayDoors(context);
    if ("error" in two) {
      return fail(two.error, 1);
    }
    const twoWayDoors = twoWayDoorShare(two.changes, two.commits, REVERTS_FROM);
    const defaults = await readDefaultShare(context);
    if ("error" in defaults) {
      return fail(defaults.error, 1);
    }
    const printed = printedOf(report, asOf, read.problems, read.skipped, {
      twoWayDoors,
      defaultShare: defaults.share,
      supersedes: defaults.supersedes,
    });
    deps.stdout(
      json
        ? `${JSON.stringify(printed)}\n`
        : text(printed, defaults.supersedes),
    );
    return 0;
  },
};
