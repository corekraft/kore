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

interface PrintedCapability {
  id: string;
  domain: string;
  file: string;
  status: string;
  rung: string | null;
  mismatch: boolean;
  products: string[];
}

interface PrintedProblem {
  capability?: string;
  item?: number;
  message: string;
}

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
  firstLive: FirstLive;
  twoWayDoors: TwoWayDoorShare;
  defaultShare: DefaultShare;
  notMeasured: string[];
  skippedLines: number;
}

const NOT_MEASURED = [
  "falls from a flag turned off: the ledger has no flag-off event, so a flag turned off by hand is not counted as a fall",
  `reverts that landed before ${REVERTS_FROM}: main's commits are read from then, so a revert of a two-way door before it is not counted`,
];

const SUPERSEDING_NOT_MEASURED =
  "superseding decisions: a default that a later decision supersedes is not counted as reverted, since the supersedes link is not read until #2777";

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

const findingLine = (finding: Finding): PrintedProblem => ({
  message: `${finding.file}:${finding.line}: ${finding.message}; ${finding.fix}`,
});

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

const capabilityLine = (capability: PrintedCapability) =>
  `  ${capability.id} (${capability.domain}): rung ${capability.rung ?? "none"}, status ${capability.status}, ${capability.mismatch ? "MISMATCH" : "matches"}`;

const dayCount = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

const firstLiveLine = (first: FirstLive) =>
  first.live
    ? `Time to first live capability, ${first.product}: ${dayCount(first.days)} from ${first.from}, reached by ${first.capability} on ${first.liveAt}`
    : `Time to first live capability, ${first.product}: none live yet; ${dayCount(first.days)} so far, counted from ${first.from}`;

function weekLine(week: LadderWeek): string {
  const products = Object.entries(week.byProduct).map(
    ([product, count]) => `${product}: ${rungCountLine(count)}`,
  );
  return `  ${week.week}: ${rungCountLine(week.overall)}${products.length === 0 ? "" : `; ${products.join("; ")}`}`;
}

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
