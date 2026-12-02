import type { Runner } from "../runtime/index.js";
import { withoutSender } from "../sender/index.js";
import { NAMED_HEAD, TRAILING_HEAD, VERDICT_LINE } from "./review-verdict.js";

// The expand step gather lives in its own unit; precheck imports it through here.
export { gatherExpandStep } from "./expand-gather.js";
// So does the guardrail inventory gather.
export { gatherGuardrailChanges } from "./guardrail-changes.js";
// So does the file-length audit item.
export { lengthAudit, type AuditFinding } from "./file-length.js";
// So does the type-cast audit item.
export { castAudit } from "./cast-audit.js";
// So does the closing-keyword audit item.
export { closingAudit } from "./closing-audit.js";
// So does the hostname claims check, which reads the claim files of the PR and of main.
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

/** One judge checklist item with the mode it read and its result. */
export interface ItemVerdict {
  item: string;
  /** The guardrail inventory rule the mode came from. */
  rule: string;
  mode: "audit" | "enforce";
  result: CheckResult;
  detail?: string;
}

export interface Checks {
  ci: Check;
  scan: Check;
  coverage: Check;
  principlesReview: Check;
  /** Present only for a contract whose diff removes lines: its expand step is proven or not. */
  expandStep?: Check;
}

export interface PrComment {
  body: string;
  author: string;
  createdAt: string;
}

/** One comment from gh's JSON, with its author's login. */
function parseComment(c: Record<string, unknown>): PrComment {
  return {
    body: text(c["body"]),
    author: text((c["author"] as Record<string, unknown> | null)?.["login"]),
    createdAt: text(c["createdAt"]),
  };
}

/** One entry of the PR's status check rollup, as gh lists it. */
export interface RollupCheck {
  name: string;
  status: string;
  conclusion: string;
  url: string;
  /** When the check run started; empty when gh gives none. */
  startedAt: string;
}

export interface PrView {
  /** The commit the PR's base branch points at now; the merge base is found from it. */
  baseSha: string;
  body: string;
  comments: PrComment[];
  /** When the newest commit on the PR was made; undefined when the PR lists none. */
  headCommittedAt: string | undefined;
  /** The commit the PR's branch points at now. */
  headSha: string;
  rollup: RollupCheck[];
}

/** The repository and PR number that each coverage error's next step names. */
type GatherTarget = { repo: string; pr: number };

/** The workflow job that holds CI, and the one that holds the scans. */
const CI_JOB = "check";
const SCAN_JOB = "scan";
/**
 * The dispatch-only workflow file and job that run the full suites and coverage, once per landing
 * (#2238). The file is its own workflow, so a dispatch never posts a check on the PR head; a landing
 * is judged on a green full job for its exact head, whichever path lands it: `queue merge` dispatches
 * it, and a hand `judge merge` refuses without one.
 */
export const FULL_WORKFLOW = "full.yml";
export const FULL_JOB = "full";
/** How many of the workflow's newest dispatched runs are read for the head. */
const FULL_RUNS = 100;

/** The gh arguments that read the dispatched full runs (newest first) and one run's jobs. */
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

/** gh's stderr, or a note that gh printed none: the cause a coverage error names. */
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

/** The record gh printed, parsed; undefined when the output is not a JSON object. */
function recordOf(stdout: string): Row | undefined {
  try {
    const value: unknown = JSON.parse(stdout);
    return isRow(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The list gh printed, parsed; undefined when the output is not a JSON array. */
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

/** The run id in a check's details URL; 0 when the URL names none. */
function runId(url: string): number {
  return Number(/\/actions\/runs\/(\d+)/.exec(url)?.[1] ?? 0);
}

/** When a check run started, in milliseconds; 0 when gh gives no start time. */
function startedMs(entry: RollupCheck): number {
  const ms = Date.parse(entry.startedAt);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * The newest rollup entry named `name`. A head can carry several runs of a check (a rerun after
 * a fixed main, or a reopened PR), and gh lists the old ones first, so the highest run id wins;
 * a rerun inside one run shares its id, so the later start decides between those.
 */
function newest(view: PrView, name: string): RollupCheck | undefined {
  return view.rollup
    .filter((c) => c.name === name)
    .sort((a, b) => runId(a.url) - runId(b.url) || startedMs(a) - startedMs(b))
    .at(-1);
}

function job(view: PrView, name: string): Check {
  const found = newest(view, name);
  if (found === undefined) {
    return { result: "missing", detail: `no "${name}" check on the PR` };
  }
  const result = fromConclusion(found.status, found.conclusion);
  return result === "pass"
    ? { result }
    : { result, detail: `${name}: ${found.conclusion || found.status}` };
}

/**
 * Whether a review covers the PR's current head. A review that names a commit
 * (`head <sha>`) is current only if that is the head; otherwise it must be newer
 * than the head commit.
 */
function current(view: PrView, comment: PrComment): boolean {
  const named = NAMED_HEAD.exec(comment.body)?.[1]?.toLowerCase();
  if (named !== undefined) {
    return view.headSha.toLowerCase().startsWith(named);
  }
  return (
    view.headCommittedAt !== undefined &&
    Date.parse(comment.createdAt) > Date.parse(view.headCommittedAt)
  );
}

/**
 * The newest `principles-review:` comment from a known reviewer, made after the head
 * commit, decides. A review from anyone else, or from before the head commit, is not
 * trusted: the result is unverified, not a pass.
 */
export function reviewCheck(view: PrView, reviewers: readonly string[]): Check {
  // A sender line is read past, so it is never taken for the verdict or its head.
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

/**
 * Coverage is the full job of the head's newest dispatched run of the full workflow: the unit suites
 * with their coverage thresholds gate it, so a green full job is the coverage gate. A run for another
 * head does not count, and no run for the head is missing, never a pass.
 */
async function coverage(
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

/** The verdict on one dispatched run's full job: green passes, red fails, and no conclusion yet is pending. */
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

/** CI, scan, coverage and principles-review results, gathered through read-only gh calls. */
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
