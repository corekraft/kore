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

/** The workflow job that holds CI, and the one that holds the scans. */
const CI_JOB = "check";
const SCAN_JOB = "scan";
/**
 * The suites that run with the coverage threshold: each is one step in the CI job that runs it
 * (check.yml split them into parallel jobs, #2581). static-checks' "Harness tests" step runs the
 * hook checks, which have no threshold, so it is not a coverage step.
 */
const COVERAGE_STEPS = [
  { job: "unit-kore", step: "Kore and reference app unit tests" },
  { job: "unit-harness", step: "Harness unit tests" },
];

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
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
 * Each coverage suite with whether its job ran and its step's result. A suite's step is read from
 * the job that runs it, never from another job's steps.
 */
function suiteSteps(jobs: { name?: string; steps?: unknown }[]) {
  return COVERAGE_STEPS.map((suite) => {
    const ciJob = jobs.find((j) => j.name === suite.job);
    const steps: { name?: string; conclusion?: string }[] = Array.isArray(
      ciJob?.steps,
    )
      ? ciJob.steps
      : [];
    return {
      ...suite,
      ran: ciJob !== undefined,
      stepRun: steps.find((s) => s.name === suite.step),
    };
  });
}

async function coverage(
  runner: Runner,
  root: string,
  repo: string,
  pr: PrView,
): Promise<Check> {
  const url = newest(pr, CI_JOB)?.url ?? "";
  const run = /\/actions\/runs\/(\d+)/.exec(url)?.[1];
  if (run === undefined) {
    return {
      result: "missing",
      detail: "no CI run on the PR to read coverage out of",
    };
  }
  const done = await runner.run(
    "gh",
    ["run", "view", run, "--repo", repo, "--json", "jobs"],
    {
      cwd: root,
    },
  );
  if (done.code !== 0) {
    return { result: "missing", detail: `gh run view ${run} failed` };
  }
  try {
    const parsed = JSON.parse(done.stdout) as { jobs?: unknown };
    const jobs: { name?: string; steps?: unknown }[] = Array.isArray(
      parsed.jobs,
    )
      ? parsed.jobs
      : [];
    const found = suiteSteps(jobs);
    const noJob = found.find((f) => !f.ran);
    if (noJob !== undefined) {
      return {
        result: "missing",
        detail: `no "${noJob.job}" job in run ${run}`,
      };
    }
    const absent = found.find((f) => f.stepRun === undefined);
    if (absent !== undefined) {
      return {
        result: "missing",
        detail: `no "${absent.step}" step in the "${absent.job}" job of run ${run}`,
      };
    }
    const bad = found.find((f) => f.stepRun?.conclusion !== "success");
    if (bad === undefined) {
      return { result: "pass" };
    }
    const concluded = bad.stepRun?.conclusion ?? "";
    return {
      result: concluded === "" ? "pending" : "fail",
      detail: `${bad.step}: ${concluded === "" ? "not finished" : concluded}`,
    };
  } catch {
    return {
      result: "missing",
      detail: `gh run view ${run} returned unreadable output`,
    };
  }
}

/** CI, scan, coverage and principles-review results, gathered through read-only gh calls. */
export async function gatherChecks(
  runner: Runner,
  root: string,
  repo: string,
  view: PrView,
  reviewers: readonly string[],
): Promise<Checks> {
  return {
    ci: job(view, CI_JOB),
    scan: job(view, SCAN_JOB),
    coverage: await coverage(runner, root, repo, view),
    principlesReview: reviewCheck(view, reviewers),
  };
}
