import type { FileSystem } from "../runtime/index.js";
import type { Fetch } from "./ingest.js";
import type { Outcome } from "./publish.js";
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

type Env = Readonly<Record<string, string | undefined>>;
export type Refusal = { ok: false; stderr: string[] };
export type ReadOutcome =
  { ok: true; environment: string; field: UptimeField } | Refusal;

export const ENVIRONMENT_NAME = /^[a-z][a-z0-9-]{0,39}$/u;
const DAY_FILE = /^\d{4}-\d{2}-\d{2}$/u;

export const refuse = (...lines: string[]): Refusal => ({
  ok: false,
  stderr: lines.map((line) => `${line}\n`),
});

async function linesOf(
  fs: FileSystem,
  logDir: string,
): Promise<string[] | undefined> {
  let names: string[];
  try {
    names = await fs.readdir(logDir);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  const lines: string[] = [];
  for (const day of names.filter((name) => DAY_FILE.test(name)).sort()) {
    const text = await fs.readFile(`${logDir}/${day}`);
    lines.push(...text.split("\n").filter((line) => line.trim() !== ""));
  }
  return lines;
}

async function readUptimeOf(
  fs: FileSystem,
  logDir: string,
  observedAt: string,
): Promise<ReadOutcome> {
  const environment = logDir.replace(/\/+$/u, "").split("/").at(-1) ?? "";
  if (!ENVIRONMENT_NAME.test(environment)) {
    return refuse(
      `The log folder ${logDir} is named "${environment}", which is not an environment name. Rename the folder to lowercase letters, digits and hyphens, starting with a letter, such as nonprod, then run the command again. Nothing is printed or posted.`,
    );
  }
  const lines = await linesOf(fs, logDir);
  return fieldOf(environment, lines, observedAt);
}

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

export async function dryRunUptimeOf(
  fs: FileSystem,
  logDir: string,
  observedAt: string,
): Promise<Outcome> {
  const read = await readUptimeOf(fs, logDir, observedAt);
  return read.ok
    ? {
        ok: true,
        stdout: `${JSON.stringify({ [read.environment]: read.field }, null, 2)}\n`,
      }
    : read;
}

export async function postUptimeOf(
  fs: FileSystem,
  logDir: string,
  observedAt: string,
  env: Env,
  fetch: Fetch,
): Promise<Outcome> {
  const read = await readUptimeOf(fs, logDir, observedAt);
  if (!read.ok) {
    return read;
  }
  const url = env.COCKPIT_INGEST_URL;
  if (!url) {
    return refuse(
      "COCKPIT_INGEST_URL is not set. Set it to the Undercurrent ingest address, then run the command again. Nothing is posted.",
    );
  }
  const token = env.COCKPIT_INGEST_TOKEN;
  if (!token) {
    return refuse(
      "COCKPIT_INGEST_TOKEN is not set. Set it to the Undercurrent ingest credential, then run the command again. Nothing is posted.",
    );
  }
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        service: UNDERCURRENT_SERVICE,
        uptime: { [read.environment]: read.field },
      }),
    });
  } catch (error) {
    return refuse(
      `Could not post the uptime field to Undercurrent: ${error instanceof Error ? error.message : String(error)}. Check the network, then run the command again. Nothing is recorded as up.`,
    );
  }
  if (!response.ok) {
    return refuse(
      `Undercurrent refused the uptime field with status ${response.status}. Check the ingest route and the credential, then run the command again. Nothing is recorded as up.`,
    );
  }
  return {
    ok: true,
    stdout: `Posted the uptime field of ${read.environment} to Undercurrent (status ${response.status}).\n`,
  };
}
