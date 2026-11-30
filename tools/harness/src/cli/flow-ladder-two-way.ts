// The reads behind the two-way door share in `flow ladder` (#2187): every merged pull request, with the safety pattern its body declares as the judge reads it, and each commit on main since REVERTS_FROM, with its message and landing time. Read-only: one `gh pr list` call and GET calls through the injected runner. A failed read comes back as an error that names the fix.
import type { MainCommit, MergedChange } from "../flow/index.js";
import { parseDeclaration } from "../judge/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";

const REPO = "corekraft/kore";
/** The day main's commits are read from: the day of the first merge the ledger records. A revert that landed before it is not counted. */
export const REVERTS_FROM = "2026-11-08";
/** The most merged pull requests one listing reads; a listing at this size may be missing some. */
const MERGED_LIMIT = 5000;
const FIELDS = "number,mergedAt,mergeCommit,body";
const COMMIT_PAGE = 100;
/** The most commit pages read; past them the reader refuses, rather than miss a revert. */
const COMMIT_PAGES = 50;

/** What the two-way door share reads: each merged pull request and each commit on main since REVERTS_FROM. */
export interface TwoWayRead {
  changes: MergedChange[];
  commits: MainCommit[];
}

type Raw = Record<string, unknown>;

const asRecord = (value: unknown): Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : {};

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** A GitHub time as a date; undefined when it is not a time. */
const timeOf = (value: unknown): Date | undefined => {
  const time = Date.parse(textOf(value) ?? "");
  return Number.isNaN(time) ? undefined : new Date(time);
};

/** One gh entry as a merged change, or undefined when gh printed no number or merge time for it. */
function changeOf(raw: Raw): MergedChange | undefined {
  const number = raw["number"];
  const mergedAt = timeOf(raw["mergedAt"]);
  if (typeof number !== "number" || mergedAt === undefined) {
    return undefined;
  }
  const mergeCommit = textOf(asRecord(raw["mergeCommit"])["oid"]);
  const declaration = parseDeclaration(textOf(raw["body"]) ?? "");
  return {
    number,
    mergedAt,
    ...(mergeCommit === undefined ? {} : { mergeCommit }),
    ...(declaration.ok ? { safetyPattern: declaration.pattern } : {}),
  };
}

/** A gh answer's JSON list, or the message saying why it is not one. */
function listOf(stdout: string, what: string): Raw[] | string {
  let value: unknown;
  try {
    value = JSON.parse(stdout);
  } catch {
    return `${what} did not print JSON; the gh version may have changed its output.`;
  }
  return Array.isArray(value)
    ? value.map(asRecord)
    : `${what} did not print a JSON list; the gh version may have changed its output.`;
}

/** Every merged pull request in one listing, or the message saying why it could not be read. */
async function mergedOf(runner: Runner): Promise<MergedChange[] | string> {
  const found = await runner.run("gh", [
    "pr",
    "list",
    "--repo",
    REPO,
    "--state",
    "merged",
    "--limit",
    String(MERGED_LIMIT),
    "--json",
    FIELDS,
  ]);
  if (found.code !== 0) {
    const text = `${found.stderr}${found.stdout}`.trim();
    return `gh pr list failed: ${text === "" ? `exit code ${found.code}` : text}. Is gh installed and logged in (gh auth status)?`;
  }
  const listed = listOf(found.stdout, "gh pr list");
  if (typeof listed === "string") {
    return listed;
  }
  if (listed.length >= MERGED_LIMIT) {
    return `gh pr list returned ${MERGED_LIMIT} merged pull requests, the most this read takes, so the two-way door share would miss some. Raise MERGED_LIMIT in tools/harness/src/cli/flow-ladder-two-way.ts, then rerun.`;
  }
  return listed.flatMap((raw) => changeOf(raw) ?? []);
}

/** One page of main's commits as commits, the page's entries count being its length. */
function commitsIn(entries: Raw[]): MainCommit[] {
  return entries.flatMap((raw) => {
    const detail = asRecord(raw["commit"]);
    const sha = textOf(raw["sha"]);
    const message = textOf(detail["message"]);
    const at = textOf(asRecord(detail["committer"])["date"]);
    return sha === undefined || message === undefined || at === undefined
      ? []
      : [{ sha, at, message }];
  });
}

/** Every commit on main since REVERTS_FROM, read page by page; a page shorter than a full one ends the read. */
async function commitsOf(runner: Runner): Promise<MainCommit[] | string> {
  const commits: MainCommit[] = [];
  for (let page = 1; page <= COMMIT_PAGES; page++) {
    const found = await runner.run("gh", [
      "api",
      "--method",
      "GET",
      `repos/${REPO}/commits?sha=main&since=${REVERTS_FROM}T00:00:00Z&per_page=${COMMIT_PAGE}&page=${page}`,
    ]);
    if (found.code !== 0) {
      const text = `${found.stderr}${found.stdout}`.trim();
      return `gh could not read main's commits: ${text === "" ? `exit code ${found.code}` : text}. Check gh auth status, then rerun.`;
    }
    const listed = listOf(found.stdout, "gh api commits");
    if (typeof listed === "string") {
      return listed;
    }
    commits.push(...commitsIn(listed));
    if (listed.length < COMMIT_PAGE) {
      return commits;
    }
  }
  return `gh had more than ${COMMIT_PAGES * COMMIT_PAGE} commits on main since ${REVERTS_FROM}, so some reverts would be missing. Raise COMMIT_PAGES in tools/harness/src/cli/flow-ladder-two-way.ts, then rerun.`;
}

/** The merged pull requests and the commits on main that the two-way door share reads, or the error that says what to fix. */
export async function readTwoWayDoors(
  context: CommandContext,
): Promise<TwoWayRead | { error: string }> {
  const { runner } = context.deps;
  const changes = await mergedOf(runner);
  if (typeof changes === "string") {
    return { error: changes };
  }
  const commits = await commitsOf(runner);
  if (typeof commits === "string") {
    return { error: commits };
  }
  return { changes, commits };
}
