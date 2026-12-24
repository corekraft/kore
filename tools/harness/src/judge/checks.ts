import type { AuthorTrust, MarkerAuthor } from "../marker-author/index.js";
import type { Runner } from "../runtime/index.js";
import { principlesCheck, type CarryOption } from "./checks-review.js";
import { INTEGRATION_JOB, withIntegration } from "./integration-check.js";
import { fullRunOf } from "./full-run.js";
import { mergeCheck } from "./full-run-merge.js";
import { text, type Row } from "./json-rows.js";

export { coverage } from "./full-run.js";

export { FULL_JOB, FULL_WORKFLOW, fullRunListArgs } from "./full-run-args.js";
export { gatherExpandStep } from "./expand-gather.js";
export { challengeOf, type ReadWriter } from "./self-change.js";
export { current, currentOn, reviewCheck } from "./checks-review.js";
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
  mergedResult?: Check;
  serviceFlagKey?: Check;
}

export interface PrComment {
  body: string;
  author?: string | undefined;
  type?: string | undefined;
  appSlug?: string | undefined;
  createdAt: string;
}

export interface RollupCheck {
  name: string;
  status: string;
  conclusion: string;
  url: string;
  startedAt: string;
}

export interface PrView {
  author?: MarkerAuthor | undefined;
  baseRefName?: string;
  baseSha: string;
  body: string;
  comments: PrComment[];
  headCommittedAt: string | undefined;
  headSha: string;
  rollup: RollupCheck[];
  commitShas?: readonly string[];
}

export type GatherTarget = {
  repo: string;
  pr: number;
  runs?: readonly FullRunRow[];
  carry?: CarryOption;
  integration?: boolean;
  mergedResult?: boolean;
  trust: AuthorTrust | undefined;
};

export const CI_JOB = "check";
export const SCAN_JOB = "scan";
export type FullRunRow = Row;

export function parsePrView(
  stdout: string,
): Omit<PrView, "comments"> | undefined {
  try {
    const view = JSON.parse(stdout) as Record<string, unknown>;
    const list = (key: string): Record<string, unknown>[] =>
      Array.isArray(view[key]) ? (view[key] as Record<string, unknown>[]) : [];
    return {
      baseRefName: text(view["baseRefName"]),
      baseSha: text(view["baseRefOid"]),
      body: text(view["body"]),
      headSha: text(view["headRefOid"]),
      commitShas: list("commits")
        .map((c) => text(c["oid"]))
        .filter((sha) => sha !== ""),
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

export async function gatherChecks(
  runner: Runner,
  root: string,
  target: GatherTarget,
  view: PrView,
  reviewers: readonly string[],
): Promise<Checks> {
  const ci = job(view, CI_JOB);
  const run = await fullRunOf(runner, root, target, view);
  return {
    ci:
      target.integration === true
        ? withIntegration(ci, job(view, INTEGRATION_JOB))
        : ci,
    scan: job(view, SCAN_JOB),
    coverage: run.check,
    principlesReview: await principlesCheck(
      { runner, root, repo: target.repo },
      view,
      reviewers,
      target.carry,
      target.trust,
    ),
    ...(target.mergedResult === true
      ? {
          mergedResult: mergeCheck(
            run.jobs,
            run.check.detail ?? "the full run could not be read",
          ),
        }
      : {}),
  };
}
