import type { FileSystem } from "../runtime/index.js";
import type { Outcome } from "./publish.js";
import type { Fetch } from "./ingest.js";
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

type ReadOutcome =
  | { ok: true; environment: string; field: UptimeField }
  | { ok: false; stderr: string[] };

const ENVIRONMENT_NAME = /^[a-z][a-z0-9-]{0,39}$/u;
const DAY_FILE = /^\d{4}-\d{2}-\d{2}$/u;

function environmentOf(logDir: string): string {
  return (
    logDir
      .split("/")
      .filter((part) => part !== "")
      .at(-1) ?? ""
  );
}

function minuteOf(observedAt: string): string {
  return `${observedAt.slice(0, 16)}Z`;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function linesOf(
  fs: FileSystem,
  logDir: string,
): Promise<string[] | undefined> {
  let names: string[];
  try {
    names = await fs.readdir(logDir);
  } catch (error) {
    if (isMissing(error)) {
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
  const environment = environmentOf(logDir);
  if (!ENVIRONMENT_NAME.test(environment)) {
    return {
      ok: false,
      stderr: [
        `The log folder ${logDir} is named "${environment}", which is not an environment name. Rename the folder to lowercase letters, digits and hyphens, starting with a letter, such as nonprod, then run the command again. Nothing is printed or posted.\n`,
      ],
    };
  }
  const lines = await linesOf(fs, logDir);
  const classified = classifyUptime({
    now: minuteOf(observedAt),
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
  if (problems.length > 0) {
    return { ok: false, stderr: problems.map((problem) => `${problem}\n`) };
  }
  return { ok: true, environment, field };
}

export async function dryRunUptimeOf(
  fs: FileSystem,
  logDir: string,
  observedAt: string,
): Promise<Outcome> {
  const read = await readUptimeOf(fs, logDir, observedAt);
  if (!read.ok) {
    return read;
  }
  return {
    ok: true,
    stdout: `${JSON.stringify({ [read.environment]: read.field }, null, 2)}\n`,
  };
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
    return {
      ok: false,
      stderr: [
        "COCKPIT_INGEST_URL is not set. Set it to the Undercurrent ingest address, then run the command again. Nothing is posted.\n",
      ],
    };
  }
  const token = env.COCKPIT_INGEST_TOKEN;
  if (!token) {
    return {
      ok: false,
      stderr: [
        "COCKPIT_INGEST_TOKEN is not set. Set it to the Undercurrent ingest credential, then run the command again. Nothing is posted.\n",
      ],
    };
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
    return {
      ok: false,
      stderr: [
        `Could not post the uptime field to Undercurrent: ${error instanceof Error ? error.message : String(error)}. Check the network, then run the command again. Nothing is recorded as up.\n`,
      ],
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      stderr: [
        `Undercurrent refused the uptime field with status ${response.status}. Check the ingest route and the credential, then run the command again. Nothing is recorded as up.\n`,
      ],
    };
  }
  return {
    ok: true,
    stdout: `Posted the uptime field of ${read.environment} to Undercurrent (status ${response.status}).\n`,
  };
}
