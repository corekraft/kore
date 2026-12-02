import { CommandError } from "../runtime/index.js";

const RETRO_MARKER = /^(\W*Last retrospective: )(\S.*?)[ \t\r]*$/gm;
const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export const PLANS_DIR = "infra/plans";

export class MarkerError extends CommandError {}

const notAMarker = (value: string): string =>
  `"${value}" is not a retrospective marker; write a date (YYYY-MM-DD) or a UTC timestamp with date -u +%Y-%m-%dT%H:%M:%SZ`;

export function markerInstant(value: string): number {
  if (BARE_DATE.test(value)) {
    const midnight = new Date(`${value}T00:00:00`);
    return midnight.toLocaleDateString("sv") === value
      ? midnight.getTime()
      : Number.NaN;
  }
  if (UTC_TIMESTAMP.test(value)) {
    const instant = Date.parse(value);
    return Number.isFinite(instant) &&
      new Date(instant).toISOString() === value.replace(/Z$/, ".000Z")
      ? instant
      : Number.NaN;
  }
  return Number.NaN;
}

export function lastRetrospective(
  plans: Readonly<Record<string, string>>,
): string | null {
  let latest: string | null = null;
  let latestAt = Number.NEGATIVE_INFINITY;
  for (const [plan, markdown] of Object.entries(plans)) {
    for (const match of markdown.matchAll(RETRO_MARKER)) {
      const prefix = match[1] ?? "";
      const value = match[2] ?? "";
      const instant = markerInstant(value);
      if (!Number.isFinite(instant)) {
        const line = markdown
          .slice(0, (match.index ?? 0) + prefix.length)
          .split("\n").length;
        throw new MarkerError(
          `${PLANS_DIR}/${plan}:${line}: ${notAMarker(value)}`,
        );
      }
      if (instant > latestAt) {
        latest = value;
        latestAt = instant;
      }
    }
  }
  return latest;
}

export function windowStart(marker: string | undefined): number {
  if (!marker) {
    return 0;
  }
  const instant = markerInstant(marker);
  if (!Number.isFinite(instant)) {
    throw new MarkerError(notAMarker(marker));
  }
  return instant;
}
