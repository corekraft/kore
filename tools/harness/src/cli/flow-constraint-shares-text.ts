import type {
  ConstraintShares,
  HostLevel,
  HostPressure,
} from "../flow/index.js";
import { sendBacksPerMergedChangeLine } from "./flow-lines.js";

const load = (value: number | null): string =>
  value === null ? "n/a" : String(Math.round(value * 100) / 100);

function levelLine(level: HostLevel): string {
  const worsened =
    level.load.baseline.status === "ok" && level.load.baseline.worsened;
  const platform = level.platform ? "platform up" : "loop only";
  return `  ${level.sessions} sessions, ${platform}: ${level.samples} samples, load median ${load(level.load.median)} peak ${load(level.load.peak)}${worsened ? " (worsened)" : ""}`;
}

function hostLoadLines({
  samples,
  trailingDays,
  levels,
}: HostPressure): string[] {
  if (samples === 0) {
    return ["Host load against sessions: no host-sample in this range"];
  }
  return [
    `Host load against sessions: ${samples} samples; flagged when above the median of the ${trailingDays} days before by more than their spread`,
    ...levels.map(levelLine),
  ];
}

export function shareLines(shares: ConstraintShares): string[] {
  return [
    sendBacksPerMergedChangeLine(shares.sendBacksPerMergedChange),
    ...hostLoadLines(shares.hostPressure),
  ];
}
