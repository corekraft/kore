// The send-back share and host load lines of `flow constraint` (#2169): the send-backs per merged change, through the flow report's own line, then the load against live sessions. Pure: it formats the figures the flow domain returns, and reads nothing.
import type {
  ConstraintShares,
  HostLevel,
  HostPressure,
} from "../flow/index.js";
import { sendBacksPerMergedChangeLine } from "./flow-lines.js";

/** A load as printed: at most two decimals, and n/a where no sample read it. */
const load = (value: number | null): string =>
  value === null ? "n/a" : String(Math.round(value * 100) / 100);

/** One line per live-session count: the samples, the median and peak load, and whether the load rose above its baseline. */
function levelLine(level: HostLevel): string {
  const worsened =
    level.load.baseline.status === "ok" && level.load.baseline.worsened;
  const platform = level.platform ? "platform up" : "loop only";
  return `  ${level.sessions} sessions, ${platform}: ${level.samples} samples, load median ${load(level.load.median)} peak ${load(level.load.peak)}${worsened ? " (worsened)" : ""}`;
}

/** The host load heading and one line per session count; a window with no host-sample says so, never a zero. */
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

/** The send-back share, then the host load against sessions. */
export function shareLines(shares: ConstraintShares): string[] {
  return [
    sendBacksPerMergedChangeLine(shares.sendBacksPerMergedChange),
    ...hostLoadLines(shares.hostPressure),
  ];
}
