import type { Fetch } from "./ingest.js";
import { probeTilesOf, type ProbeResult } from "./tiles-probe.js";
import {
  ENVIRONMENT_NAME,
  fieldOf,
  refuse,
  type Refusal,
  type UptimeField,
} from "./uptime-publish.js";

export interface UptimeCheck {
  environment: string;
  field: UptimeField;
  problem: string | null;
}

export type TilesCheck = ({ ok: true } & UptimeCheck) | Refusal;

export async function tilesCheckOf(
  url: string,
  environment: string,
  observedAt: string,
  fetch: Fetch,
): Promise<TilesCheck> {
  if (!ENVIRONMENT_NAME.test(environment)) {
    return refuse(
      `The environment "${environment}" is not an environment name. Use lowercase letters, digits and hyphens, starting with a letter, such as nonprod, then run the command again. Nothing is printed or posted.`,
    );
  }
  const probe = await probeTilesOf(url, fetch);
  const read = fieldOf(
    environment,
    [probeRecordOf(observedAt, probe)],
    observedAt,
  );
  if (!read.ok) {
    return read;
  }
  return {
    ok: true,
    environment,
    field: read.field,
    problem: probe.ok ? null : problemOf(probe),
  };
}

function probeRecordOf(observedAt: string, probe: ProbeResult): string {
  const outcome = probe.ok
    ? { ok: true, status: 200 }
    : { ok: false, status: null };
  return JSON.stringify({
    minute: `${observedAt.slice(0, 16)}Z`,
    results: { page: outcome, tileWrite: null, tileRead: null, stream: null },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
}

function problemOf(probe: Extract<ProbeResult, { ok: false }>): string {
  return `The tiles check failed ${probe.attempts} tries. The last try: ${probe.problem}.`;
}
