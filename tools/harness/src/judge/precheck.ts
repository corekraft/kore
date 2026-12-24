import type { CommandContext } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherExpandStep,
  gatherGuardrailChanges,
  hostnameClaims,
  lengthAudit,
  readIdentity,
  challengeOf,
  type AuditFinding,
  type Check,
  type Checks,
  type HostnameClaimReport,
  type PrView,
  type ReadWriter,
} from "./checks.js";
import { readChangeCommits } from "./change-authors.js";
import type { ChangedFile } from "./diff.js";
import {
  declarationOf,
  declaredHints,
  frictionFields,
  frictionOf,
  type Api,
  parseDeclaration,
  verdictReport,
  releaseEvidence,
  type Declaration,
  type Pattern,
  type Report,
} from "./precheck-pattern.js";
import { readAppChecks, type AppTarget } from "./precheck-app.js";
import { invalidReport } from "./precheck-report.js";
import { attachLiveRun } from "./live-run.js";
import { gatheredOf, type Gathered } from "./precheck-checks.js";
import { retirementOf, withRetirement } from "./retire-gather.js";
import type { RetireRead } from "./retire-gather.js";
import { apiFor, gh, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";
import { withToolingOnly } from "./tooling-only.js";

export type { Report };

export interface PrecheckOptions {
  app?: boolean;
  upstreamGate?: "audit" | "enforce";
  ownerStop?: () => Promise<string | undefined>;
  readWriter?: ReadWriter | undefined;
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
  release: Check | undefined,
): boolean =>
  verdict.patternMatches &&
  Object.values(checks).every((c) => c.result === "pass") &&
  hostnames.refusals.length === 0 &&
  release?.result !== "fail";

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

async function expandedOf(
  read: Parameters<typeof readExpandStep>[0] & RetireRead,
  gathered: Checks,
  verdictFor: (expandProven: boolean) => ReturnType<typeof assess>,
) {
  const unproven = verdictFor(false);
  const retirement = await retirementOf(read);
  if (retirement?.accepted === true) {
    return { verdict: verdictFor(true), checks: gathered };
  }
  const expand = unproven.patternMatches
    ? undefined
    : await readExpandStep(read);
  const verdict =
    expand === undefined ? unproven : verdictFor(expand.result === "pass");
  const checks: Checks =
    expand === undefined ? gathered : { ...gathered, expandStep: expand };
  return { verdict: withRetirement(verdict, retirement), checks };
}

async function appPrecheck(
  context: CommandContext,
  target: AppTarget,
): Promise<Report> {
  const { pr, reviewers, view } = target;
  const declaration = parseDeclaration(view.body);
  if (!declaration.ok) {
    return invalidReport(pr, reviewers, declaration.reason);
  }
  if (declaration.pattern === "staged-release") {
    return invalidReport(
      pr,
      reviewers,
      "staged-release is for a release file under infra/environments/nonprod/services in the kore repository, and an app pull request does not change that file. Declare a pattern that fits the app diff.",
    );
  }
  const read = await readAppChecks(context, target);
  const friction = frictionOf(view.body);
  return {
    pr,
    head: view.headSha,
    reviewers: [...reviewers],
    ok: Object.values(read.checks).every((c) => c.result === "pass"),
    pattern: declaration.pattern,
    idea: declaration.idea,
    declaration: { ok: true },
    checks: read.checks,
    patternMatches: true,
    unverified: read.unverified,
    ...(friction.length === 0 ? {} : { friction }),
  };
}

async function provenOf(read: {
  context: CommandContext;
  root: string;
  repo: string;
  pr: number;
  pattern: Pattern;
  view: PrView;
  files: ChangedFile[];
  reviewers: readonly string[];
  readWriter?: ReadWriter | undefined;
  carry?: Gathered["carry"];
}) {
  const { context, root, repo, pr, pattern, view, files, reviewers, carry } =
    read;
  const unavailable: string[] = [];
  const identical = await readIdentity(
    { runner: context.deps.runner, root, pattern },
    view,
    files,
    (note) => unavailable.push(note),
  );
  const release = await releaseEvidence(
    context.deps,
    () => apiFor(context, root, repo, pr, false),
    repo,
    pr,
    view.headSha,
  );
  const proven =
    pattern === "no-behaviour-change" && release !== undefined
      ? new Set([...identical, ...release.proven])
      : identical;
  const challenge = await challengeOf({
    fs: context.deps.fs,
    root,
    view,
    reviewers,
    pattern,
    carry: carry && { ...carry, runner: context.deps.runner, repo },
    paths: files.flatMap((file) =>
      file.previousPath === "" || file.previousPath === file.path
        ? [file.path]
        : [file.path, file.previousPath],
    ),
    readWriter: read.readWriter,
    readCommits: () =>
      readChangeCommits(context.deps.runner, { root, repo, pr }),
  });
  return { proven, unavailable, releaseProof: release?.check, challenge };
}

type PrecheckArgs = [
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  reviewers: readonly string[],
  options?: PrecheckOptions,
];

export async function precheck(...args: PrecheckArgs): Promise<Report> {
  const [context, root, repo, pr, reviewers, options = {}] = args;
  const view = await readPr(context, root, repo, pr);
  if (options.app === true) {
    return appPrecheck(context, { root, repo, pr, reviewers, view });
  }
  const declaration = await declarationOf(context.deps, view.body);
  if (!declaration.ok) {
    return invalidReport(pr, reviewers, declaration.reason);
  }
  const { api, files, base, carry, ...light } = await gatheredOf({
    context,
    root,
    repo,
    pr,
    view,
    reviewers,
    declaration,
  });
  const hints = withToolingOnly(
    await declaredHints(declaration, {
      api,
      repo,
      view: { ...view, activation: { context, stop: options.ownerStop } },
      files,
      mode: options.upstreamGate,
    }),
    declaration,
    files,
  );
  const { proven, unavailable, releaseProof, challenge } = await provenOf({
    context,
    root,
    repo,
    pr,
    carry,
    pattern: declaration.pattern,
    view,
    files,
    reviewers,
    readWriter: options.readWriter,
  });
  const verdictFor = (expandProven: boolean) =>
    assess(declaration.pattern, hints, files, expandProven, proven);
  const hostnames = await claimsOf({ context, api, root, repo, view, files });
  const { verdict, checks } = await expandedOf(
    { context, root, repo, pr, view, reviewers, declaration, api, files },
    { ...base, ...challenge },
    verdictFor,
  );
  const changes = await diffChanges(api, repo, files, view, declaration.idea);
  return attachLiveRun(api, repo, declaration, {
    pr,
    head: view.headSha,
    reviewers: [...reviewers],
    ok: readyOf(verdict, checks, hostnames, releaseProof),
    pattern: declaration.pattern,
    idea: declaration.idea,
    declaration: { ok: true },
    checks,
    ...(releaseProof === undefined ? {} : { releaseProof }),
    hints,
    ...verdictReport(verdict, changes),
    unverified: [...verdict.unverified, ...unavailable],
    ...(hostnames.touches ? { hostnames } : {}),
    ...frictionFields(view.body),
    ...light,
  });
}
