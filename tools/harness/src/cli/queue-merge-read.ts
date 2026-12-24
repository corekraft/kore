import {
  itemsOf,
  verdictCarryOn,
  type MergeQueueInput,
  type QueuedPr,
} from "../queue/index.js";
import {
  CI_JOB,
  gatherAppChecks,
  gatherChecks,
  approvedHead,
  authoredOf,
  carriedTrailOf,
  INTEGRATION_JOB,
  isLightPullRequest,
  job,
  lightHeadsOf,
  localFlagOn,
  sendBackStanding,
  readPr,
  RELEASE_BRANCH,
  releaseProofOn,
  SCAN_JOB,
  trailFromRecord,
  trustOf,
  withLightReview,
  type AppChecks,
  type FullRunRow,
  type GatherTarget,
  type PrView,
} from "../judge/index.js";
import { ownerLoginFor, reviewersOf } from "./judge-owner.js";
import type { CommandContext } from "../runtime/index.js";
import { bdPriorities } from "./queue-bd.js";
import { listRows } from "./queue-gh.js";
import {
  evidenceAt,
  fullRunsOf,
  judgeRead,
  type Pull,
} from "./queue-judge-reads.js";

export { judgeRead };
import {
  graphOf,
  openIssues,
  productsOf,
  rankingOf,
} from "./queue-lanes-ready.js";

const INTEGRATION_FLAG = "judge-integration-check";
const REFERENCE = /Refs #(\d+)/;
const PULL_FIELDS = "number,baseRefName,headRefOid,mergeStateStatus,body";
const AUTHORS_FIX =
  "Check `gh auth status` and the PR number, then rerun `harness queue merge`.";
const RELEASE_FIELDS = `${PULL_FIELDS},headRefName,isCrossRepository`;

export type ReadMode =
  | { readonly app: false; readonly platform?: string }
  | { readonly app: true; readonly platform: string };

const PLATFORM: ReadMode = { app: false };

const APP_REFERENCE = /Refs ([\w.-]+\/[\w.-]+)#(\d+)/g;

function appIssue(text: string, platform: string): number | undefined {
  for (const match of text.matchAll(APP_REFERENCE)) {
    if (match[1]?.toLowerCase() === platform.toLowerCase()) {
      return Number(match[2]);
    }
  }
  return undefined;
}

function referencedIssue(body: unknown, mode: ReadMode): number | undefined {
  const text = typeof body === "string" ? body : "";
  if (mode.app) {
    return appIssue(text, mode.platform);
  }
  const match = REFERENCE.exec(text);
  return match === null ? undefined : Number(match[1]);
}

interface ReadScope {
  readonly context: CommandContext;
  readonly repo: string;
  readonly root: string;
  readonly mode: ReadMode;
  readonly owner: string;
  readonly releaseGate: boolean;
  readonly integration: boolean;
  readonly waitForChecks: boolean;
  readonly carryOn: boolean;
  readonly fullRuns: () => Promise<FullRunRow[]>;
}

type Reviewers = () => Promise<string[]>;

interface FullFacts {
  readonly readyExceptCoverage: boolean;
  readonly fullRunInFlight: boolean;
}

const NO_FULL_FACTS: FullFacts = {
  readyExceptCoverage: false,
  fullRunInFlight: false,
};

async function checksOf(
  { context, root, mode }: ReadScope,
  target: GatherTarget,
  view: PrView,
  reviewers: string[],
): Promise<AppChecks["checks"]> {
  const { runner } = context.deps;
  if (mode.app) {
    return (await gatherAppChecks(runner, root, target, view, reviewers))
      .checks;
  }
  const trust = await trustOf(context.deps.fs, root);
  const scoped = trust === undefined ? target : { ...target, trust };
  const gathered = await gatherChecks(runner, root, scoped, view, reviewers);
  const { repo, pr } = target;
  const light = await isLightPullRequest(context, root, repo, pr, view);
  const heads = light
    ? await lightHeadsOf(
        { runner, root, repo: target.repo },
        view,
        reviewers,
        target.carry,
        trust,
      )
    : [view.headSha];
  return withLightReview(gathered, view, light, heads, trust);
}

async function fullFactsOf(
  scope: ReadScope,
  reviewers: Reviewers,
  pull: Pull,
): Promise<FullFacts> {
  const { context, repo, root, mode } = scope;
  const { pr, head } = pull;
  const view = await judgeRead(() => readPr(context, root, repo, pr));
  const trusted = await judgeRead(reviewers);
  const runs = await scope.fullRuns();
  const carry = {
    base: view.baseRefName ?? "",
    carryOn: scope.carryOn,
    warn: (line: string) => context.deps.stderr(`${line}\n`),
  };
  const integration = scope.integration ? { integration: true } : {};
  const checks = await judgeRead(() =>
    checksOf(scope, { repo, pr, runs, carry, ...integration }, view, trusted),
  );
  const evidence = mode.app ? head : await evidenceAt(scope, pull);
  return {
    readyExceptCoverage:
      checks.ci.result === "pass" &&
      (mode.app || checks.scan?.result === "pass") &&
      checks.principlesReview.result === "pass" &&
      evidence === head &&
      checks.coverage.result === "missing",
    fullRunInFlight: runs.some(
      (run) => run["headSha"] === head && run["status"] !== "completed",
    ),
  };
}

async function evidenceHeadOf(
  scope: ReadScope,
  pull: Pull,
  approved: boolean,
  behindMain: boolean,
): Promise<string | undefined> {
  if (scope.mode.app) {
    return approved ? pull.head : undefined;
  }
  return approved && !behindMain ? evidenceAt(scope, pull) : undefined;
}

const releaseRow = (
  { releaseGate }: ReadScope,
  row: Record<string, unknown>,
): boolean =>
  releaseGate &&
  row["headRefName"] === RELEASE_BRANCH &&
  row["isCrossRepository"] === false;

async function pendingChecksOf(
  { context, repo, root, mode, integration }: ReadScope,
  pr: number,
): Promise<string[]> {
  const view = await judgeRead(() => readPr(context, root, repo, pr));
  const named = mode.app ? [CI_JOB] : [CI_JOB, SCAN_JOB];
  const required = integration ? [...named, INTEGRATION_JOB] : named;
  return required.filter((name) => job(view, name).result === "pending");
}

async function queuedOf(
  scope: ReadScope,
  reviewers: Reviewers,
  row: Record<string, unknown>,
  pull: Pull,
): Promise<QueuedPr> {
  const { pr: number, head } = pull;
  const trail = await judgeRead(async () => {
    const authored = await authoredOf(
      scope.context,
      scope.root,
      scope.repo,
      number,
      AUTHORS_FIX,
    );
    const record = { ...row, ...authored };
    return scope.carryOn
      ? await carriedTrailOf(scope.context, scope, record, number, scope.owner)
      : trailFromRecord(record, number, scope.owner);
  });
  const approved = approvedHead(trail, head);
  const held = sendBackStanding(trail, head) !== undefined;
  const behindMain = row["mergeStateStatus"] === "BEHIND";
  const release = releaseRow(scope, row);
  const pendingChecks =
    approved && scope.waitForChecks
      ? await pendingChecksOf(scope, number)
      : undefined;
  return {
    number,
    head,
    approved,
    held,
    behindMain,
    ...(release ? { release } : {}),
    evidenceHead: await evidenceHeadOf(
      scope,
      pull,
      approved,
      behindMain && !release,
    ),
    issue: referencedIssue(row["body"], scope.mode),
    ...(approved ? NO_FULL_FACTS : await fullFactsOf(scope, reviewers, pull)),
    ...(pendingChecks === undefined ? {} : { pendingChecks }),
  };
}

function pullOf(row: Record<string, unknown>): Pull | undefined {
  const number = row["number"];
  const head = row["headRefOid"];
  const base = row["baseRefName"];
  return typeof number === "number" && typeof head === "string"
    ? { pr: number, head, base: typeof base === "string" ? base : "" }
    : undefined;
}

export async function readMergeQueue(
  context: CommandContext,
  root: string,
  repo: string,
  mode: ReadMode = PLATFORM,
): Promise<MergeQueueInput> {
  const issues = await openIssues(context, root, mode.platform);
  const graph = graphOf(issues);
  const ranking = await rankingOf(context);
  const priorities = itemsOf({
    issues,
    edges: graph.edges,
    priorities: await bdPriorities(context.deps, root),
    ranking,
    products: productsOf(graph),
  });
  const releaseGate =
    !mode.app && (await judgeRead(() => releaseProofOn(context.deps)));
  const integration =
    !mode.app && (await localFlagOn(context.deps.fs, root, INTEGRATION_FLAG));
  const fields = releaseGate ? RELEASE_FIELDS : PULL_FIELDS;
  const rows = await listRows(
    context,
    repo,
    root,
    ["pr", "list", "--state", "open", "--json", fields],
    "PR list",
  );
  const owner = await judgeRead(() => ownerLoginFor(context, repo));
  const carryOn = await verdictCarryOn(context.deps.fs, root);
  let runs: Promise<FullRunRow[]> | undefined;
  const fullRuns = () => {
    runs ??= fullRunsOf(context, repo, root, mode.app);
    return runs;
  };
  const scope = {
    context,
    repo,
    root,
    mode,
    owner,
    releaseGate,
    integration,
    waitForChecks: carryOn,
    carryOn,
    fullRuns,
  };
  let trusted: Promise<string[]> | undefined;
  const reviewers: Reviewers = () => {
    trusted ??= reviewersOf(context, repo);
    return trusted;
  };
  const prs = await Promise.all(
    rows.flatMap((row) => {
      const pull = pullOf(row);
      return pull === undefined ? [] : [queuedOf(scope, reviewers, row, pull)];
    }),
  );
  return { prs, priorities, ranked: ranking !== null };
}
