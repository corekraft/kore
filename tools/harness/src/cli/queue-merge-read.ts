import {
  itemsOf,
  verdictCarryOn,
  type MergeQueueInput,
  type QueuedPr,
} from "../queue/index.js";
import {
  CI_JOB,
  FULL_WORKFLOW,
  fullWorkflowPresent,
  gatherAppChecks,
  gatherChecks,
  approvedHead,
  job,
  sendBackStanding,
  JudgeError,
  readPr,
  RELEASE_BRANCH,
  releaseProofOn,
  SCAN_JOB,
  trailFromRecord,
  type AppChecks,
  type PrView,
} from "../judge/index.js";
import { ownerLoginFor, reviewersOf } from "./judge-owner.js";
import type { CommandContext } from "../runtime/index.js";
import { bdPriorities } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";
import { gh, listRows } from "./queue-gh.js";
import {
  graphOf,
  openIssues,
  productsOf,
  rankingOf,
} from "./queue-lanes-ready.js";

const EVIDENCE_CONTEXT = "kore/evidence";
const REFERENCE = /Refs #(\d+)/;
const PULL_FIELDS = "number,headRefOid,mergeStateStatus,body,reviews,comments";
const RELEASE_FIELDS = `${PULL_FIELDS},headRefName,isCrossRepository`;

export type ReadMode =
  | { readonly app: false; readonly platform?: string }
  | { readonly app: true; readonly platform: string };

const PLATFORM: ReadMode = { app: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const recordOf = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};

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
  readonly waitForChecks: boolean;
}

function parsedStatus(text: string, head: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    throw new QueueError(
      `gh returned unreadable commit status for ${head.slice(0, 7)}; rerun the command.`,
    );
  }
}

async function evidenceAt(
  { context, repo, root }: ReadScope,
  head: string,
): Promise<string | undefined> {
  const text = await gh(
    context,
    ["api", `repos/${repo}/commits/${head}/status`],
    root,
  );
  const statuses = parsedStatus(text, head);
  const list = recordOf(statuses)["statuses"];
  const evidence = (Array.isArray(list) ? list : [])
    .map(recordOf)
    .find((status) => status["context"] === EVIDENCE_CONTEXT);
  return evidence?.["state"] === "success" ? head : undefined;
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

type Checks = AppChecks["checks"];

async function checksOf(
  { context, root, mode }: ReadScope,
  target: { repo: string; pr: number },
  view: PrView,
  reviewers: string[],
): Promise<Checks> {
  const { runner } = context.deps;
  if (mode.app) {
    const app = await gatherAppChecks(runner, root, target, view, reviewers);
    return app.checks;
  }
  return gatherChecks(runner, root, target, view, reviewers);
}

async function fullFactsOf(
  scope: ReadScope,
  reviewers: Reviewers,
  pr: number,
  head: string,
): Promise<FullFacts> {
  const { context, repo, root, mode } = scope;
  const view = await judgeRead(() => readPr(context, root, repo, pr));
  const trusted = await judgeRead(reviewers);
  const checks = await judgeRead(() =>
    checksOf(scope, { repo, pr }, view, trusted),
  );
  const evidence = mode.app ? head : await evidenceAt(scope, head);
  const present =
    !mode.app || (await fullWorkflowPresent(context.deps.runner, root, repo));
  const runs = present
    ? await listRows(
        context,
        repo,
        root,
        [
          "run",
          "list",
          "--workflow",
          FULL_WORKFLOW,
          "--event",
          "workflow_dispatch",
          "--json",
          "databaseId,headSha,status",
        ],
        "run list",
      )
    : [];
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

export async function judgeRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof JudgeError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

async function evidenceHeadOf(
  scope: ReadScope,
  head: string,
  approved: boolean,
  behindMain: boolean,
): Promise<string | undefined> {
  if (scope.mode.app) {
    return approved ? head : undefined;
  }
  return approved && !behindMain ? evidenceAt(scope, head) : undefined;
}

const releaseRow = (
  { releaseGate }: ReadScope,
  row: Record<string, unknown>,
): boolean =>
  releaseGate &&
  row["headRefName"] === RELEASE_BRANCH &&
  row["isCrossRepository"] === false;

async function pendingChecksOf(
  { context, repo, root, mode }: ReadScope,
  pr: number,
): Promise<string[]> {
  const view = await judgeRead(() => readPr(context, root, repo, pr));
  const required = mode.app ? [CI_JOB] : [CI_JOB, SCAN_JOB];
  return required.filter((name) => job(view, name).result === "pending");
}

async function queuedOf(
  scope: ReadScope,
  reviewers: Reviewers,
  row: Record<string, unknown>,
  { number, head }: { number: number; head: string },
): Promise<QueuedPr> {
  const trail = await judgeRead(async () =>
    trailFromRecord(row, number, scope.owner),
  );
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
      head,
      approved,
      behindMain && !release,
    ),
    issue: referencedIssue(row["body"], scope.mode),
    ...(approved
      ? NO_FULL_FACTS
      : await fullFactsOf(scope, reviewers, number, head)),
    ...(pendingChecks === undefined ? {} : { pendingChecks }),
  };
}

function pullOf(
  row: Record<string, unknown>,
): { number: number; head: string } | undefined {
  const number = row["number"];
  const head = row["headRefOid"];
  return typeof number === "number" && typeof head === "string"
    ? { number, head }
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
    priorities: await bdPriorities(context.deps.runner, root),
    ranking,
    products: productsOf(graph),
  });
  const releaseGate =
    !mode.app && (await judgeRead(() => releaseProofOn(context.deps)));
  const fields = releaseGate ? RELEASE_FIELDS : PULL_FIELDS;
  const rows = await listRows(
    context,
    repo,
    root,
    ["pr", "list", "--state", "open", "--json", fields],
    "PR list",
  );
  const owner = await judgeRead(() => ownerLoginFor(context, repo));
  const waitForChecks = await verdictCarryOn(context.deps.fs, root);
  const scope = {
    context,
    repo,
    root,
    mode,
    owner,
    releaseGate,
    waitForChecks,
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
