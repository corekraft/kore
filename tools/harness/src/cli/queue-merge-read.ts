// The reads `queue merge` plans from: each open pull request's head, merge state, approval and
// evidence at its head, and the computed priority of each issue it refers to. Reads GitHub, bd and
// the ranking; writes nothing.
import {
  itemsOf,
  type MergeQueueInput,
  type QueuedPr,
} from "../queue/index.js";
import {
  FULL_WORKFLOW,
  gatherChecks,
  JudgeError,
  readPr,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { reviewersOf } from "./judge-shared.js";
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
const PULL_FIELDS = "number,headRefOid,mergeStateStatus,body,reviews";

/** Whether a value is a JSON object, by a type guard: an array or a scalar is not one. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const recordOf = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};

/** The first issue a body refers to with `Refs #n`, or undefined when it names none. */
function referencedIssue(body: unknown): number | undefined {
  const match = REFERENCE.exec(typeof body === "string" ? body : "");
  return match === null ? undefined : Number(match[1]);
}

/** Whether a review approves exactly this head: an APPROVED review of that commit, never an older one. */
function approvesHead(review: unknown, head: string): boolean {
  const { state, commit } = recordOf(review);
  return state === "APPROVED" && recordOf(commit)["oid"] === head;
}

/** Where the reads run: the gh context, the repository every call names, and the checkout gh runs in. */
interface ReadScope {
  readonly context: CommandContext;
  readonly repo: string;
  readonly root: string;
}

/** The commit status gh returned, parsed; a reply that is not JSON is named with the rerun. */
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

/** The head's evidence, when GitHub's latest kore/evidence status there succeeded; undefined otherwise. */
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

/** The logins the judge trusts for principles-review verdicts, read once and only when a read needs them. */
type Reviewers = () => Promise<string[]>;

/** The two full-run facts a pull request carries when the judge has not approved it yet. */
interface FullFacts {
  readonly readyExceptCoverage: boolean;
  readonly fullRunInFlight: boolean;
}

/** An approved pull request needs no full-run facts: the planner never dispatches for one. */
const NO_FULL_FACTS: FullFacts = {
  readyExceptCoverage: false,
  fullRunInFlight: false,
};

/**
 * Whether an unapproved pull request is ready except coverage, and whether a full run for its head is
 * in flight. The judge's own checks are read through its gather: CI, scan and principles review must
 * pass, the kore/evidence status must succeed at the head, and coverage must be the one check missing.
 */
async function fullFactsOf(
  scope: ReadScope,
  reviewers: Reviewers,
  pr: number,
  head: string,
): Promise<FullFacts> {
  const { context, repo, root } = scope;
  const view = await judgeRead(() => readPr(context, root, repo, pr));
  const trusted = await judgeRead(reviewers);
  const checks = await judgeRead(() =>
    gatherChecks(context.deps.runner, root, { repo, pr }, view, trusted),
  );
  const evidence = await evidenceAt(scope, head);
  const runs = await listRows(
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
  );
  return {
    readyExceptCoverage:
      checks.ci.result === "pass" &&
      checks.scan.result === "pass" &&
      checks.principlesReview.result === "pass" &&
      evidence === head &&
      checks.coverage.result === "missing",
    fullRunInFlight: runs.some(
      (run) => run["headSha"] === head && run["status"] !== "completed",
    ),
  };
}

/** A judge read's refusal, as the queue's own: the judge's message already names the next step. */
async function judgeRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof JudgeError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

/**
 * One open pull request as the planner sees it. Evidence is read only for an approved pull request
 * that is current with main: the planner never lands any other, so no other needs a read. The full
 * facts are read only for one the judge has not approved yet: the planner dispatches for no other.
 */
async function queuedOf(
  scope: ReadScope,
  reviewers: Reviewers,
  row: Record<string, unknown>,
  { number, head }: { number: number; head: string },
): Promise<QueuedPr> {
  const approved = (Array.isArray(row["reviews"]) ? row["reviews"] : []).some(
    (review) => approvesHead(review, head),
  );
  const behindMain = row["mergeStateStatus"] === "BEHIND";
  return {
    number,
    head,
    approved,
    behindMain,
    evidenceHead:
      approved && !behindMain ? await evidenceAt(scope, head) : undefined,
    issue: referencedIssue(row["body"]),
    ...(approved
      ? NO_FULL_FACTS
      : await fullFactsOf(scope, reviewers, number, head)),
  };
}

/** The pull request number and head of a row gh returned, or undefined for a row that lacks either. */
function pullOf(
  row: Record<string, unknown>,
): { number: number; head: string } | undefined {
  const number = row["number"];
  const head = row["headRefOid"];
  return typeof number === "number" && typeof head === "string"
    ? { number, head }
    : undefined;
}

/**
 * The planner's input: every open pull request, and each open issue's computed item for the order
 * the queue lands in. A ranking is read here, so the order is the same as lanes-ready's.
 */
export async function readMergeQueue(
  context: CommandContext,
  root: string,
  repo: string,
): Promise<MergeQueueInput> {
  const issues = await openIssues(context, root);
  const graph = graphOf(issues);
  const ranking = await rankingOf(context);
  const priorities = itemsOf({
    issues,
    edges: graph.edges,
    priorities: await bdPriorities(context.deps.runner, root),
    ranking,
    products: productsOf(graph),
  });
  const rows = await listRows(
    context,
    repo,
    root,
    ["pr", "list", "--state", "open", "--json", PULL_FIELDS],
    "PR list",
  );
  const scope = { context, repo, root };
  // The trusted reviewers are read once, and only if an unapproved pull request needs them.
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
