import type { Runner } from "../runtime/index.js";
import { withoutSender } from "../sender/index.js";
import { NAMED_HEAD, TRAILING_HEAD, VERDICT_LINE } from "./review-verdict.js";

export { gatherExpandStep } from "./expand-gather.js";
export { challengeOf, type ReadWriter } from "./self-change.js";
export { gatherGuardrailChanges } from "./guardrail-changes.js";
export { lengthAudit, type AuditFinding } from "./file-length.js";
export { castAudit } from "./cast-audit.js";
export { closingAudit } from "./closing-audit.js";
export {
  hostnameClaims,
  type HostnameClaimCheck,
  type HostnameClaimReport,
} from "./hostname-claims.js";

export { readIdentity } from "./identity.js";

export const RESULTS = [
  "pass",
  "fail",
  "pending",
  "missing",
  "unverified",
] as const;
export type CheckResult = (typeof RESULTS)[number];

export interface Check {
  result: CheckResult;
  detail?: string;
}

export interface ItemVerdict extends Check {
  item: string;
  rule: string;
  mode: "audit" | "enforce";
}

export interface Checks {
  ci: Check;
  scan?: Check;
  coverage: Check;
  principlesReview: Check;
  expandStep?: Check;
  loopChallenge?: Check;
}

export interface PrComment {
  body: string;
  author: string;
  createdAt: string;
}

function parseComment(c: Record<string, unknown>): PrComment {
  return {
    body: text(c["body"]),
    author: text((c["author"] as Record<string, unknown> | null)?.["login"]),
    createdAt: text(c["createdAt"]),
  };
}

export interface RollupCheck {
  name: string;
  status: string;
  conclusion: string;
  url: string;
  startedAt: string;
}

export interface PrView {
  baseSha: string;
  body: string;
  comments: PrComment[];
  headCommittedAt: string | undefined;
  headSha: string;
  rollup: RollupCheck[];
}

export type GatherTarget = { repo: string; pr: number };

export const CI_JOB = "check";
export const SCAN_JOB = "scan";
export const FULL_WORKFLOW = "full.yml";
export const FULL_JOB = "full";
const FULL_RUNS = 100;

const listArgs = (repo: string): string[] => [
  "run",
  "list",
  "--repo",
  repo,
  "--workflow",
  FULL_WORKFLOW,
  "--event",
  "workflow_dispatch",
  "--limit",
  String(FULL_RUNS),
  "--json",
  "databaseId,headSha,url",
];

const viewArgs = (repo: string, run: number): string[] => [
  "run",
  "view",
  String(run),
  "--repo",
  repo,
  "--json",
  "status,jobs,url",
];

const ghCause = (stderr: string): string =>
  stderr.trim() || "gh printed no error text";

const typed = (args: string[]): string => `\`gh ${args.join(" ")}\``;
const rerun = (pr: number) => `then rerun \`harness pr check ${pr}\`.`;

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function recordOf(stdout: string): Row | undefined {
  try {
    const value: unknown = JSON.parse(stdout);
    return isRow(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function arrayOf(stdout: string): unknown[] | undefined {
  try {
    const value: unknown = JSON.parse(stdout);
    return Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function parsePrView(stdout: string): PrView | undefined {
  try {
    const view = JSON.parse(stdout) as Record<string, unknown>;
    const list = (key: string): Record<string, unknown>[] =>
      Array.isArray(view[key]) ? (view[key] as Record<string, unknown>[]) : [];
    return {
      baseSha: text(view["baseRefOid"]),
      body: text(view["body"]),
      comments: list("comments").map(parseComment),
      headSha: text(view["headRefOid"]),
      headCommittedAt: list("commits")
        .map((c) => text(c["committedDate"]))
        .filter((d) => d !== "")
        .sort()
        .at(-1),
      rollup: list("statusCheckRollup").map((c) => ({
        name: text(c["name"]),
        status: text(c["status"]),
        conclusion: text(c["conclusion"]),
        url: text(c["detailsUrl"]),
        startedAt: text(c["startedAt"]),
      })),
    };
  } catch {
    return undefined;
  }
}

function fromConclusion(status: string, conclusion: string): CheckResult {
  if (status.toUpperCase() !== "COMPLETED") {
    return "pending";
  }
  return conclusion.toUpperCase() === "SUCCESS" ? "pass" : "fail";
}

function runId(url: string): number {
  return Number(/\/actions\/runs\/(\d+)/.exec(url)?.[1] ?? 0);
}

function startedMs(entry: RollupCheck): number {
  const ms = Date.parse(entry.startedAt);
  return Number.isNaN(ms) ? 0 : ms;
}

function newest(view: PrView, name: string): RollupCheck | undefined {
  return view.rollup
    .filter((c) => c.name === name)
    .sort((a, b) => runId(a.url) - runId(b.url) || startedMs(a) - startedMs(b))
    .at(-1);
}

export function job(view: PrView, name: string): Check {
  const found = newest(view, name);
  if (found === undefined) {
    return { result: "missing", detail: `no "${name}" check on the PR` };
  }
  const result = fromConclusion(found.status, found.conclusion);
  return result === "pass"
    ? { result }
    : { result, detail: `${name}: ${found.conclusion || found.status}` };
}

export function current(view: PrView, comment: PrComment): boolean {
  const named = NAMED_HEAD.exec(comment.body)?.[1]?.toLowerCase();
  if (named !== undefined) {
    return view.headSha.toLowerCase().startsWith(named);
  }
  return (
    view.headCommittedAt !== undefined &&
    Date.parse(comment.createdAt) > Date.parse(view.headCommittedAt)
  );
}

export function reviewCheck(view: PrView, reviewers: readonly string[]): Check {
  const reviews = view.comments
    .map((c) => ({ ...c, body: withoutSender(c.body) }))
    .filter((c) => VERDICT_LINE.test(c.body));
  if (reviews.length === 0) {
    return {
      result: "missing",
      detail:
        "no `principles-review:` comment; run the principles-review agent and post its verdict as `principles-review: No violations.` or `principles-review: <n> violations`",
    };
  }
  const trusted = reviews
    .filter((c) => reviewers.includes(c.author) && current(view, c))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .at(-1);
  if (trusted === undefined) {
    return {
      result: "unverified",
      detail: `no principles-review comment from ${reviewers.join(" or ")} for the current head (name it as "head <sha>", or post it after the head commit); rerun the review on the current head`,
    };
  }
  const verdict = (VERDICT_LINE.exec(trusted.body)?.[1] ?? "")
    .replace(TRAILING_HEAD, "")
    .trim();
  return /^no violations\.?$/i.test(verdict)
    ? { result: "pass" }
    : { result: "fail", detail: verdict };
}

export async function coverage(
  runner: Runner,
  root: string,
  target: GatherTarget,
  view: PrView,
): Promise<Check> {
  const { repo, pr } = target;
  const listed = await runner.run("gh", listArgs(repo), { cwd: root });
  if (listed.code !== 0) {
    return {
      result: "missing",
      detail: `gh run list failed: ${ghCause(listed.stderr)}. Check \`gh auth status\`, ${rerun(pr)}`,
    };
  }
  const rows = arrayOf(listed.stdout);
  if (rows === undefined) {
    return {
      result: "missing",
      detail: `gh run list returned unreadable output, not a JSON list: ${ghCause(listed.stderr)}. Run ${typed(listArgs(repo))} by hand to see what it printed, ${rerun(pr)}`,
    };
  }
  const own = rows
    .filter(isRow)
    .find((row) => text(row["headSha"]) === view.headSha);
  if (own === undefined || typeof own["databaseId"] !== "number") {
    return {
      result: "missing",
      detail: `no full run for ${view.headSha.slice(0, 7)}: land it through harness queue merge, which dispatches ${FULL_WORKFLOW}'s ${FULL_JOB} job for the head`,
    };
  }
  return fullJobCheck(runner, root, target, own["databaseId"]);
}

async function fullJobCheck(
  runner: Runner,
  root: string,
  target: GatherTarget,
  run: number,
): Promise<Check> {
  const { repo, pr } = target;
  const done = await runner.run("gh", viewArgs(repo, run), { cwd: root });
  if (done.code !== 0) {
    return {
      result: "missing",
      detail: `gh run view ${run} failed: ${ghCause(done.stderr)}. Check \`gh auth status\`, ${rerun(pr)}`,
    };
  }
  const view = recordOf(done.stdout);
  if (view === undefined) {
    return {
      result: "missing",
      detail: `gh run view ${run} returned unreadable output, not a JSON object: ${ghCause(done.stderr)}. Run ${typed(viewArgs(repo, run))} by hand to see what it printed, ${rerun(pr)}`,
    };
  }
  const jobs = Array.isArray(view["jobs"]) ? view["jobs"].filter(isRow) : [];
  const full = jobs.find((entry) => entry["name"] === FULL_JOB);
  if (full === undefined) {
    return {
      result: "missing",
      detail: `no "${FULL_JOB}" job in run ${run}, so that run did not run the full suites: land it through \`harness queue merge\`, which dispatches ${FULL_WORKFLOW}'s ${FULL_JOB} job for the head`,
    };
  }
  const concluded = text(full["conclusion"]);
  if (concluded === "") {
    return { result: "pending", detail: `${FULL_JOB}: not finished` };
  }
  return concluded === "success"
    ? { result: "pass" }
    : { result: "fail", detail: `${FULL_JOB}: ${concluded}` };
}

export async function gatherChecks(
  runner: Runner,
  root: string,
  target: GatherTarget,
  view: PrView,
  reviewers: readonly string[],
): Promise<Checks> {
  return {
    ci: job(view, CI_JOB),
    scan: job(view, SCAN_JOB),
    coverage: await coverage(runner, root, target, view),
    principlesReview: reviewCheck(view, reviewers),
  };
}
