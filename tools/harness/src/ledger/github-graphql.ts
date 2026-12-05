import type { Runner, RunResult } from "../runtime/index.js";
import { RATE_LIMITED, rateLimited } from "./github-rate.js";

export type Raw = Record<string, unknown>;

const QUERY_HEAD =
  "query($owner: String!, $name: String!) {\n  repository(owner: $owner, name: $name) {\n";
const QUERY_TAIL = "\n  }\n}";

const noop = () => Promise.resolve();

const recordOf = (value: unknown): Raw | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : undefined;

const messageOf = (error: unknown): string => {
  const message = recordOf(error)?.["message"];
  return typeof message === "string" ? message : "an unnamed error";
};

const isNotFound = (error: unknown): boolean =>
  recordOf(error)?.["type"] === "NOT_FOUND";

const isRateLimit = (error: unknown): boolean =>
  recordOf(error)?.["type"] === "RATE_LIMITED" ||
  RATE_LIMITED.test(messageOf(error));

function parse(text: string): Raw | undefined {
  try {
    return recordOf(JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

async function failure(
  runner: Runner,
  what: string,
  found: RunResult,
): Promise<string> {
  const text = `${found.stderr}${found.stdout}`.trim();
  if (RATE_LIMITED.test(text)) {
    return rateLimited({ runner, refresh: noop }, what, "graphql");
  }
  return `gh ${what} failed: ${text === "" ? `exit code ${found.code}` : text}. Is gh installed and logged in (gh auth status)?`;
}

export async function repositoryGraphql(
  runner: Runner,
  what: string,
  repo: string,
  selection: string,
): Promise<Raw | string> {
  const [owner = "", name = ""] = repo.split("/");
  const found = await runner.run("gh", [
    "api",
    "graphql",
    "-f",
    `query=${QUERY_HEAD}${selection}${QUERY_TAIL}`,
    "-f",
    `owner=${owner}`,
    "-f",
    `name=${name}`,
  ]);
  const body = parse(found.stdout);
  const raw = body?.["errors"];
  const errors: unknown[] = Array.isArray(raw) ? raw : [];
  if (errors.some(isRateLimit)) {
    return rateLimited({ runner, refresh: noop }, what, "graphql");
  }
  if (errors.some(isNotFound)) {
    const messages = errors.map(messageOf).join("; ");
    return `gh ${what} could not find what it lists: ${messages} Check the number and the repository, then rerun.`;
  }
  if (errors.length > 0) {
    const messages = errors.map(messageOf).join("; ");
    return `gh ${what} could not be read: ${messages}. Check gh auth status, then rerun.`;
  }
  if (found.code !== 0) {
    return failure(runner, what, found);
  }
  const repository = recordOf(recordOf(body?.["data"])?.["repository"]);
  if (repository === undefined) {
    return `gh ${what} printed an answer the harness cannot read; rerun the command, and if it repeats, check gh auth status.`;
  }
  return repository;
}
