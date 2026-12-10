import type { CommandContext } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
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
import { parseDiff, type ChangedFile } from "./diff.js";
import {
  declarationOf,
  frictionFields,
  frictionOf,
  withManifestSides,
  type Api,
  hintsOf,
  parseDeclaration,
  verdictReport,
  withMode,
  releaseEvidence,
  type Declaration,
  type Pattern,
  type Report,
  REPORT_ONLY_CHECKS,
} from "./precheck-pattern.js";
import { readAppChecks, type AppTarget } from "./precheck-app.js";
import { finishReport } from "./precheck-finish.js";
import { apiFor, gh, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

export type { Report };

export interface PrecheckOptions {
  app?: boolean;
  upstreamGate?: "audit" | "enforce";
  ownerStop?: () => Promise<string | undefined>;
  readWriter?: ReadWriter | undefined;
}

const filesWithSides = (api: Api, repo: string, view: PrView, text: string) =>
  withManifestSides(parseDiff(text), api, repo, view.baseSha, view.headSha);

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
  Object.entries(checks).every(
    ([name, c]) => REPORT_ONLY_CHECKS.has(name) || c.result === "pass",
  ) &&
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
  read: Parameters<typeof readExpandStep>[0],
  gathered: Checks,
  verdictFor: (expandProven: boolean) => ReturnType<typeof assess>,
) {
  const unproven = verdictFor(false);
  const expand = unproven.patternMatches
    ? undefined
    : await readExpandStep(read);
  const verdict =
    expand === undefined ? unproven : verdictFor(expand.result === "pass");
  const checks: Checks =
    expand === undefined ? gathered : { ...gathered, expandStep: expand };
  return { verdict, checks };
}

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

async function appPrecheck(
  context: CommandContext,
  target: AppTarget,
): Promise<Report> {
  const { pr, reviewers, view } = target;
  const declaration = parseDeclaration(view.body);
  if (!declaration.ok) {
    return invalidReport(pr, reviewers, declaration.reason);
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
}) {
  const { context, root, repo, pr, pattern, view, files, reviewers } = read;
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
    paths: files.flatMap((file) =>
      file.previousPath === "" || file.previousPath === file.path
        ? [file.path]
        : [file.path, file.previousPath],
    ),
    readWriter: read.readWriter,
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
  const { runner } = context.deps;
  const read = await readDiff(context, root, repo, pr, view);
  const base = await gatherChecks(runner, root, { repo, pr }, view, reviewers);
  const api = apiFor(context, root, repo, pr, read.local);
  const files = await filesWithSides(api, repo, view, read.text);
  const hints = withMode(
    await hintsOf(
      declaration.pattern,
      api,
      repo,
      { ...view, activation: { context, stop: options.ownerStop } },
      files,
    ),
    options.upstreamGate,
    declaration.pattern,
  );
  const { proven, unavailable, releaseProof, challenge } = await provenOf({
    context,
    root,
    repo,
    pr,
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
    { context, root, repo, pr, view, reviewers, declaration },
    { ...base, ...challenge },
    verdictFor,
  );
  const changes = await diffChanges(api, repo, files, view, declaration.idea);
  return finishReport(
    { context, root, repo, api, declaration, files, rawDiff: read.text },
    {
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
    },
  );
}
