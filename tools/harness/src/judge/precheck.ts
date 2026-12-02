import type { CommandContext } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  gatherExpandStep,
  gatherGuardrailChanges,
  hostnameClaims,
  lengthAudit,
  parsePrView,
  readIdentity,
  type AuditFinding,
  type Checks,
  type HostnameClaimReport,
  type ItemVerdict,
  type PrView,
} from "./checks.js";
import {
  parseDeclaration,
  type Declaration,
  type Pattern,
} from "./declaration.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import { hintsFor, type Hints } from "./hints.js";
import { withManifestSides, type Api } from "./manifest-source.js";
import { assess } from "./verdict.js";

export interface Report {
  pr: number;
  ok: boolean;
  head?: string;
  reviewers: string[];
  pattern: Pattern | undefined;
  idea: string | undefined;
  declaration: { ok: boolean; reason?: string };
  checks?: Checks;
  checklist?: ItemVerdict[];
  audited?: ItemVerdict[];
  hints?: Hints;
  patternMatches?: boolean;
  patternMismatch?: string;
  clusterFacing?: boolean;
  unverified?: string[];
  guardrailChanges?: string[];
  audits?: AuditFinding[];
  evidence?: AuditFinding[];
  hostnames?: HostnameClaimReport;
}

const FIX =
  "Check `gh auth status` and the PR number, then rerun `harness judge precheck <pr>`.";

async function run(
  { deps }: CommandContext,
  root: string,
  args: readonly string[],
  pr: number,
): Promise<string> {
  const done = await deps.runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new JudgeError(
      `gh ${args.slice(0, 2).join(" ")} failed for PR #${pr}: ${done.stderr.trim()}. ${FIX}`,
    );
  }
  return done.stdout;
}

async function gh(
  context: CommandContext,
  root: string,
  repo: string,
  args: readonly string[],
  pr: number,
): Promise<string> {
  return run(context, root, [...args, "--repo", repo], pr);
}

export async function readPr(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<PrView> {
  const out = await gh(
    context,
    root,
    repo,
    [
      "pr",
      "view",
      String(pr),
      "--json",
      "baseRefOid,body,comments,commits,headRefOid,statusCheckRollup",
    ],
    pr,
  );
  const view = parsePrView(out);
  if (view === undefined) {
    throw new JudgeError(`gh returned unreadable output for PR #${pr}. ${FIX}`);
  }
  return view;
}

async function diffChanges(
  api: Api,
  repo: string,
  files: ChangedFile[],
  view: PrView,
  idea: string | undefined,
): Promise<{ guardrailChanges?: string[]; audits?: AuditFinding[] }> {
  const guardrailChanges = await gatherGuardrailChanges(
    files,
    api,
    repo,
    view.baseSha,
    view.headSha,
  );
  const audits = [
    ...(await lengthAudit(api, repo, view.headSha, files)),
    ...castAudit(files),
    ...closingAudit(view.body, idea),
  ];
  return {
    ...(guardrailChanges === undefined ? {} : { guardrailChanges }),
    ...(audits.length === 0 ? {} : { audits }),
  };
}

const readyOf = (
  verdict: { patternMatches: boolean },
  checks: Checks,
  hostnames: HostnameClaimReport,
): boolean =>
  verdict.patternMatches &&
  Object.values(checks).every((c) => c.result === "pass") &&
  hostnames.refusals.length === 0;

const claimsOf = (read: {
  context: CommandContext;
  api: Api;
  root: string;
  repo: string;
  view: PrView;
  files: ChangedFile[];
}): Promise<HostnameClaimReport> =>
  hostnameClaims({
    api: read.api,
    runner: read.context.deps.runner,
    root: read.root,
    repo: read.repo,
    mainSha: read.view.baseSha,
    headSha: read.view.headSha,
    files: read.files,
  });

const readExpandStep = (read: {
  context: CommandContext;
  root: string;
  repo: string;
  pr: number;
  view: PrView;
  reviewers: readonly string[];
  declaration: Extract<Declaration, { ok: true }>;
}) =>
  read.declaration.expandStep === undefined
    ? undefined
    : gatherExpandStep({
        api: (ghArgs) =>
          gh(read.context, read.root, read.repo, ghArgs, read.pr),
        pr: read.pr,
        view: read.view,
        reviewers: read.reviewers,
        declared: {
          idea: read.declaration.idea,
          expandStep: read.declaration.expandStep,
        },
      });

const invalidReport = (
  pr: number,
  reviewers: readonly string[],
  reason: string,
): Report => ({
  pr,
  ok: false,
  reviewers: [...reviewers],
  pattern: undefined,
  idea: undefined,
  declaration: { ok: false, reason },
});

export async function precheck(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  reviewers: readonly string[],
): Promise<Report> {
  const view = await readPr(context, root, repo, pr);
  const declaration = parseDeclaration(view.body);
  if (!declaration.ok) {
    return invalidReport(pr, reviewers, declaration.reason);
  }
  const diff = await gh(context, root, repo, ["pr", "diff", String(pr)], pr);
  const { runner } = context.deps;
  const target = { repo, pr };
  const gathered = await gatherChecks(runner, root, target, view, reviewers);
  const api: Api = (args) => run(context, root, args, pr);
  const files = await withManifestSides(
    parseDiff(diff),
    api,
    repo,
    view.baseSha,
    view.headSha,
  );
  const hints = hintsFor(declaration.pattern, files);
  const unavailable: string[] = [];
  const proven = await readIdentity(
    { runner, root, pattern: declaration.pattern },
    view,
    files,
    (note) => unavailable.push(note),
  );
  const verdictFor = (expandProven: boolean) =>
    assess(declaration.pattern, hints, files, expandProven, proven);
  const unproven = verdictFor(false);
  const hostnames = await claimsOf({ context, api, root, repo, view, files });
  const expand = unproven.patternMatches
    ? undefined
    : await readExpandStep({
        context,
        root,
        repo,
        pr,
        view,
        reviewers,
        declaration,
      });
  const verdict =
    expand === undefined ? unproven : verdictFor(expand.result === "pass");
  const checks: Checks =
    expand === undefined ? gathered : { ...gathered, expandStep: expand };
  return {
    pr,
    head: view.headSha,
    reviewers: [...reviewers],
    ok: readyOf(verdict, checks, hostnames),
    pattern: declaration.pattern,
    idea: declaration.idea,
    declaration: { ok: true },
    checks,
    hints,
    ...verdict,
    unverified: [...verdict.unverified, ...unavailable],
    ...(hostnames.touches ? { hostnames } : {}),
    ...(await diffChanges(api, repo, files, view, declaration.idea)),
  };
}

const hostnameLines = (report: Report): string[] => {
  if (report.hostnames === undefined) {
    return [];
  }
  return report.hostnames.refusals.length === 0
    ? ["hostnames: the claims hold against main"]
    : report.hostnames.refusals.map((r) => `hostnames refused: ${r}`);
};

export function summary(report: Report): string {
  const head = `PR #${report.pr}: ${report.ok ? "ready for the judge" : "not ready"}`;
  if (report.checks === undefined) {
    return `${head}\n${report.declaration.reason ?? ""}\n`;
  }
  const checks = Object.entries(report.checks).map(
    ([name, c]) =>
      `${name}: ${c.result}${c.detail === undefined ? "" : ` (${c.detail})`}`,
  );
  const hints = Object.entries(report.hints ?? {}).map(
    ([k, v]) => `${k}: ${JSON.stringify(v)}`,
  );
  const mismatch =
    report.patternMismatch === undefined
      ? []
      : [`pattern mismatch: ${report.patternMismatch}`];
  const audited = (report.audited ?? []).map(
    (a) =>
      `audit: ${a.item} ${a.result}${a.detail === undefined || a.detail === "" ? "" : ` (${a.detail})`}; reported, not sent back`,
  );
  const found = (report.audits ?? []).map(
    (a) =>
      `audit: ${a.item} ${a.file}${a.line === undefined ? "" : `:${a.line}`}: ${a.detail}; fix: ${a.fix}; reported, not sent back`,
  );
  const unverified = (report.unverified ?? []).map((u) => `unverified: ${u}`);
  return [
    head,
    `pattern: ${report.pattern ?? "none"}${report.idea === undefined ? "" : ` (idea ${report.idea})`}`,
    `reviewers: ${report.reviewers.join(", ")}`,
    ...checks,
    ...audited,
    ...found,
    ...hints.map((h) => `hint ${h}`),
    ...mismatch,
    ...hostnameLines(report),
    `cluster-facing: ${report.clusterFacing === true}`,
    ...unverified,
    "",
  ].join("\n");
}
