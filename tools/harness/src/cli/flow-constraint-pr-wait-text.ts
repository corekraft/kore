import type { HoursPercentiles, PrWait, Span } from "../flow/index.js";

const HOUR_MS = 3_600_000;

const hours = (value: number | null): string =>
  value === null ? "n/a" : `${value.toFixed(1)} h`;

const percentilesOf = (figures: HoursPercentiles): string =>
  `p50 ${hours(figures.p50Hours)}, p75 ${hours(figures.p75Hours)}, p90 ${hours(figures.p90Hours)}`;

function spansOf(spans: Span[]): string {
  if (spans.length === 0) {
    return "none";
  }
  const seconds = spans.reduce((total, [from, to]) => total + (to - from), 0);
  return `${spans.length} span${spans.length === 1 ? "" : "s"}, ${hours(seconds / HOUR_MS)}`;
}

function groupLine(label: string, figures: HoursPercentiles): string {
  return figures.count === 0
    ? `  ${label}: none`
    : `  ${label}: ${figures.count}, ${percentilesOf(figures)}`;
}

export function prWaitLines(wait: PrWait): string[] {
  const { merged, openPulls } = wait;
  const open =
    openPulls.oldest === null
      ? "none"
      : `${openPulls.count} (two-way ${openPulls.twoWay}, not two-way ${openPulls.notTwoWay}); oldest #${openPulls.oldest.number} at ${hours(openPulls.oldest.ageHours)}`;
  return [
    `PR wait: resolved ${spansOf(wait.resolved)}; open ${spansOf(wait.open)}`,
    merged.all.count === 0
      ? "  Merged in the window: none"
      : `  Merged in the window: ${merged.all.count}, opening to merge ${percentilesOf(merged.all)}`,
    groupLine("Two-way door (merged)", merged.twoWay),
    groupLine("Not a two-way door (merged)", merged.notTwoWay),
    `  Open at the window's end: ${open}`,
  ];
}
