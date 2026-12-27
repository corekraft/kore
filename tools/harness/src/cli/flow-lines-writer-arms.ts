import type { ArmRow, ArmSide, WriterArms } from "../flow/index.js";

const changes = (n: number) => `${n} merged change${n === 1 ? "" : "s"}`;

const money = (value: number) => `$${value}`;

const signed = (value: number) => (value < 0 ? `-$${-value}` : money(value));

const launches = (n: number, what: string) =>
  `${n} ${what.replace("launch", n === 1 ? "launch" : "launches")}`;

const readOrNot = (value: number | null) =>
  value === null ? "not read" : String(value);

function efforts(effort: Record<string, number>): string {
  const parts = Object.entries(effort).map(([name, n]) => `${name} ${n}`);
  return parts.length === 0 ? "none" : parts.join(", ");
}

function sideText(name: string, side: ArmSide): string {
  const mean =
    side.allInPerMergedChange === null
      ? "not read"
      : money(side.allInPerMergedChange);
  return `${name}: ${changes(side.mergedChanges)}, mean all-in ${mean}, effort ${efforts(side.effort)}, blocked share ${readOrNot(side.blockedShare)}, send-backs per merged change ${readOrNot(side.sendBacksPerMergedChange)}, owner minutes per merged change ${readOrNot(side.ownerMinutesPerMergedChange)}`;
}

function rowLine(arms: WriterArms, row: ArmRow): string {
  const name = row.label === null ? "all merged changes" : `label ${row.label}`;
  const prefix = `Writer arms, ${name}:`;
  if (row.status === "insufficient merged changes") {
    return `${prefix} insufficient merged changes, Haiku ${row.haiku.mergedChanges} and Sonnet ${row.sonnet.mergedChanges} (${row.needed} needed in each arm); not read.`;
  }
  if (row.status === "insufficient prices") {
    return `${prefix} not read, no price for ${row.models.join(", ")}.`;
  }
  const at = arms.windowEffort.effort;
  const pct = Math.round(arms.confidence * 100);
  const interval = `${pct}% interval ${signed(row.interval.low)} to ${signed(row.interval.high)} (seed ${arms.seed})`;
  return `${prefix} Haiku at ${at} minus Sonnet at ${at} ${signed(row.difference)} all-in per merged change, ${interval}. ${sideText(namedSide("Haiku", row.haiku), row.haiku)}. ${sideText(namedSide("Sonnet", row.sonnet), row.sonnet)}.`;
}

function namedSide(name: string, side: ArmSide): string {
  return `${name} (${side.tiers.join(" and ")})`;
}

const SOURCE = {
  setting: "set with --window-effort",
  "most common": "not set, so the most common among randomized launches",
} as const;

function effortLine({ windowEffort, excluded }: WriterArms): string {
  const { effort, from } = windowEffort;
  const stated =
    effort === null || from === "none"
      ? "no window effort, not set and no randomized launch recorded an effort"
      : `window effort ${effort}, ${SOURCE[from]}`;
  const counts = [
    launches(
      excluded.differentEffort,
      "randomized launch at a different effort",
    ),
    launches(excluded.missingEffort, "launch with no recorded effort"),
    launches(excluded.notRandomized, "launch not randomized"),
  ];
  return `Writer arms: ${stated}. Left out of the arms and counted: ${counts.join(", ")}.`;
}

export function writerArmLines(arms: WriterArms): string[] {
  return [
    rowLine(arms, arms.overall),
    ...arms.strata.map((row) => rowLine(arms, row)),
    `Writer arms: ${changes(arms.unlabelled)} on an arm with no label recorded, in the overall figure only. The report gives no verdict; the deciding rule is the owner's, recorded on the idea.`,
    effortLine(arms),
  ];
}
