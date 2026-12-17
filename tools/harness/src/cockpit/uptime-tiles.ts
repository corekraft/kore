import type { Fetch } from "./ingest.js";
import { requestOidcTokenOf } from "./ingest.js";
import type { Outcome } from "./publish.js";
import { probeTilesOf } from "./tiles-probe.js";
import {
  ENVIRONMENT_NAME,
  fieldOf,
  refuse,
  type ReadOutcome,
} from "./uptime-publish.js";
import { UNDERCURRENT_SERVICE } from "./uptime-publish.js";

type Env = Readonly<Record<string, string | undefined>>;

async function readTilesOf(
  url: string,
  environment: string,
  observedAt: string,
  fetch: Fetch,
): Promise<ReadOutcome> {
  if (!ENVIRONMENT_NAME.test(environment)) {
    return refuse(
      `The environment "${environment}" is not an environment name. Use lowercase letters, digits and hyphens, starting with a letter, such as nonprod, then run the command again. Nothing is printed or posted.`,
    );
  }
  const probe = await probeTilesOf(url, fetch);
  const minute = `${observedAt.slice(0, 16)}Z`;
  const outcome = probe.ok
    ? { ok: true, status: 200 }
    : { ok: false, status: null };
  const record = JSON.stringify({
    minute,
    results: { page: outcome, tileWrite: null, tileRead: null, stream: null },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
  return fieldOf(environment, [record], observedAt);
}

export async function dryRunTilesUptimeOf(
  url: string,
  environment: string,
  observedAt: string,
  fetch: Fetch,
): Promise<Outcome> {
  const read = await readTilesOf(url, environment, observedAt, fetch);
  return read.ok
    ? {
        ok: true,
        stdout: `${JSON.stringify({ [read.environment]: read.field }, null, 2)}\n`,
      }
    : read;
}

export async function postTilesUptimeOf(
  url: string,
  environment: string,
  observedAt: string,
  env: Env,
  fetch: Fetch,
): Promise<Outcome> {
  const ingestUrl = env.COCKPIT_INGEST_URL;
  if (!ingestUrl) {
    return refuse(
      "COCKPIT_INGEST_URL is not set. Set it to the Undercurrent ingest address, then run the command again. Nothing is posted.",
    );
  }
  const read = await readTilesOf(url, environment, observedAt, fetch);
  if (!read.ok) {
    return read;
  }
  const token = await requestOidcTokenOf(env, fetch);
  if (!token.ok) {
    return refuse(`${token.problem} Nothing is posted.`);
  }
  let response: Response;
  try {
    response = await fetch(ingestUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        service: UNDERCURRENT_SERVICE,
        uptime: { [read.environment]: read.field },
      }),
    });
  } catch (error) {
    return refuse(
      `Could not post the uptime field to Undercurrent: ${error instanceof Error ? error.message : String(error)}. Check the network, then run the command again.`,
    );
  }
  if (!response.ok) {
    return refuse(
      `Undercurrent refused the uptime field with status ${response.status}. Check the ingest route, then run the command again.`,
    );
  }
  return {
    ok: true,
    stdout: `Posted the uptime field of ${read.environment} to Undercurrent (status ${response.status}).\n`,
  };
}
