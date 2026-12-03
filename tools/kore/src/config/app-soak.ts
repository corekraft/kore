export const defaultSoakDuration = "24h";

const auditFloorMs = 30 * 60 * 1000;

const DURATION = /^([1-9]\d*)([mhd])$/;
const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

export interface SoakRecord {
  duration?: string | undefined;
  minRequests?: number | undefined;
}

export interface ContractSoakInput {
  record: SoakRecord | undefined;
  activatedAt: Date | undefined;
  now: Date;
  observedRequests: number | undefined;
}

export interface ContractSoakVerdict {
  allowed: boolean;
  refusals: string[];
  warnings: string[];
}

export function contractSoakVerdict(
  input: ContractSoakInput,
): ContractSoakVerdict {
  const duration = input.record?.duration ?? defaultSoakDuration;
  const minRequests = input.record?.minRequests;
  const durationMs = parseDuration(duration);
  const requestsWritten = minRequests !== undefined;
  const requestsValid = minRequests === undefined || isMinRequests(minRequests);

  const refusals: string[] = [];
  if (durationMs === undefined) {
    refusals.push(badDuration(duration));
  } else {
    refusals.push(...timeRefusals(input, durationMs, duration));
  }
  if (!requestsValid) {
    refusals.push(badMinRequests(minRequests));
  }
  if (durationMs !== undefined && requestsWritten && requestsValid) {
    refusals.push(...requestRefusals(input.observedRequests, minRequests));
  }

  const warnings =
    durationMs !== undefined && durationMs < auditFloorMs
      ? [shortSoakWarning(duration)]
      : [];
  return { allowed: refusals.length === 0, refusals, warnings };
}

function timeRefusals(
  input: ContractSoakInput,
  durationMs: number,
  duration: string,
): string[] {
  const { activatedAt, now } = input;
  if (activatedAt === undefined || Number.isNaN(activatedAt.getTime())) {
    return [
      "the soak cannot be judged: no activation time is recorded for the release it follows; a contract waits for that release to be activated",
    ];
  }
  const endsAt = activatedAt.getTime() + durationMs;
  const remainingMs = endsAt - now.getTime();
  return remainingMs > 0
    ? [
        `contract refused: the release it follows soaks until ${new Date(endsAt).toISOString()}, ${formatDuration(remainingMs)} from now, of its ${duration} soak; a contract step waits for the soak`,
      ]
    : [];
}

function requestRefusals(
  observed: number | undefined,
  minRequests: number,
): string[] {
  if (observed === undefined || !Number.isFinite(observed) || observed < 0) {
    return [
      `the soak cannot be judged: soak.minRequests is ${minRequests} and no valid request count is recorded for the release it follows`,
    ];
  }
  if (observed >= minRequests) {
    return [];
  }
  const missing = minRequests - observed;
  return [
    `contract refused: ${missing} more requests are needed through the gateway during the soak (${observed} of ${minRequests}); a contract step waits for them`,
  ];
}

function isMinRequests(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

function badDuration(duration: string): string {
  return `soak.duration must be a whole number of minutes, hours or days such as 30m, 24h or 7d; got "${duration}"`;
}

function badMinRequests(minRequests: number | undefined): string {
  return `soak.minRequests must be a whole number of at least 1; omit it to turn the request count off; got ${String(minRequests)}`;
}

function shortSoakWarning(duration: string): string {
  return `soak.duration ${duration} is under 30m: accepted, but a soak this short may end before a delayed failure shows; recorded for audit`;
}

function parseDuration(text: string): number | undefined {
  const match = DURATION.exec(text);
  const count = match?.[1];
  const unit = match?.[2];
  if (count === undefined || (unit !== "m" && unit !== "h" && unit !== "d")) {
    return undefined;
  }
  return Number(count) * UNIT_MS[unit];
}

function formatDuration(ms: number): string {
  const totalMinutes = Math.ceil(ms / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) {
    parts.push(`${days}d`);
  }
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  if (minutes > 0 || parts.length === 0) {
    parts.push(`${minutes}m`);
  }
  return parts.join(" ");
}
