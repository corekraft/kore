import { checkSnapshot } from "./snapshot-check.js";
import { classifyUptime, type UptimeState } from "./uptime.js";

export const UNDERCURRENT_SERVICE = "undercurrent";

export const STRIP_PENDING = {
  strip: [],
  worstDay: null,
  deploys: null,
} as const;

export interface UptimeField {
  state: UptimeState;
  lastRecord: string | null;
  strip: readonly never[];
  worstDay: null;
  deploys: null;
  asOf: string;
}

export type Refusal = { ok: false; stderr: string[] };
export type ReadOutcome =
  { ok: true; environment: string; field: UptimeField } | Refusal;

export const ENVIRONMENT_NAME = /^[a-z][a-z0-9-]{0,39}$/u;

export const refuse = (...lines: string[]): Refusal => ({
  ok: false,
  stderr: lines.map((line) => `${line}\n`),
});

export function fieldOf(
  environment: string,
  lines: readonly string[] | undefined,
  observedAt: string,
): ReadOutcome {
  const classified = classifyUptime({
    now: `${observedAt.slice(0, 16)}Z`,
    environments: [environment],
    logs: lines === undefined ? {} : { [environment]: lines },
  })[environment];
  if (classified === undefined) {
    throw new Error(
      `The uptime classifier returned no result for ${environment}. This is a bug in the classifier call; the field is not built.`,
    );
  }
  const field: UptimeField = {
    state: classified.state,
    lastRecord:
      classified.lastRecord === null
        ? null
        : `${classified.lastRecord.slice(0, -1)}:00Z`,
    ...STRIP_PENDING,
    asOf: observedAt,
  };
  const problems = checkSnapshot(
    JSON.stringify({
      schemaVersion: 1,
      observedAt,
      generatedAt: observedAt,
      services: [
        {
          name: UNDERCURRENT_SERVICE,
          ideas: [],
          features: [],
          uptime: { [environment]: field },
        },
      ],
      plans: [],
      changes: [],
    }),
  );
  return problems.length > 0
    ? refuse(...problems)
    : { ok: true, environment, field };
}
