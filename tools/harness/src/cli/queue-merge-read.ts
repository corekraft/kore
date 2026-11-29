// The reads `queue merge` plans from: each open pull request's head, merge state, approval and
// evidence at its head, and the computed priority of each issue it refers to. Reads GitHub, bd and
// the ranking; writes nothing.
import {
  itemsOf,
  type MergeQueueInput,
  type QueuedPr,
} from "../queue/index.js";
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

/**
 * One open pull request as the planner sees it. Evidence is read only for an approved pull request
 * that is current with main: the planner never lands any other, so no other needs a read.
 */
async function queuedOf(
  scope: ReadScope,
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
  const prs = await Promise.all(
    rows.flatMap((row) => {
      const pull = pullOf(row);
      return pull === undefined ? [] : [queuedOf(scope, row, pull)];
    }),
  );
  return { prs, priorities, ranked: ranking !== null };
}
