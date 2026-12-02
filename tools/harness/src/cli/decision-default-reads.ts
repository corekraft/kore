// The reads `decision default` makes for one run (plan 18, #2264): the repository's name, the open shape:decision
// issues that carry a readable brief with their comments and verdicts, and the open graph the unblock counter
// walks. A decision whose brief cannot be read is listed as skipped, never defaulted. Read-only: it writes nothing.
import {
  BRIEF_LABEL,
  type DecisionBrief,
  matchedBy,
  PAUSED_DECISION_LABEL,
  parseBrief,
  parseVerdict,
  parseWriterMarker,
  RESERVED_CATEGORIES,
  type DueDecision,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import type { CommandContext } from "../runtime/index.js";

/** A value, or the message of the gh read that failed. */
type Result<T> = { readonly value: T } | { readonly error: string };

/** A decision the run does not default, with why: its brief is not readable. */
export interface SkippedDecision {
  readonly issue: number;
  readonly reason: string;
}

/** The decisions the default reads: each readable one as a rule input, and each skipped one with its reason. */
export interface DueRead {
  readonly due: DueDecision[];
  readonly skipped: SkippedDecision[];
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];

/** One comment on a decision as the default reads it: its author's login, body and time. */
interface Comment {
  readonly login: string;
  readonly body: string;
  readonly at: string;
}

/** A decision's view as the default reads it: when it was opened and every comment on it. */
interface View {
  readonly createdAt: string;
  readonly comments: readonly Comment[];
}

/** The repository's owner/name, read from gh repo view. */
export async function repoOf(context: CommandContext): Promise<Result<string>> {
  const view = await ghJson(context.deps.runner, "repo view", [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  const name = text(obj(view)["nameWithOwner"]);
  return name === ""
    ? {
        error:
          "gh repo view printed no nameWithOwner for this checkout, so decision default cannot name its repository. Check gh auth status and the checkout's remote, then rerun.",
      }
    : { value: name };
}

/**
 * The open shape:decision issues that carry a readable brief, in ascending order, each as the rule reads it.
 * A brief that cannot be read is skipped with the fields it lacks. The owner's login decides which comments
 * are the owner's; the open graph is read once and handed to each decision for its unblock counter.
 */
export async function readDueDecisions(
  context: CommandContext,
  repo: string,
  owner: string,
  now: string,
): Promise<Result<DueRead>> {
  const graph = await openGraph(context, repo);
  if ("error" in graph) {
    return graph;
  }
  const due: DueDecision[] = [];
  const skipped: SkippedDecision[] = [];
  const decisions = graph.value
    .filter(
      (issue) => issue.state === "open" && issue.labels.includes(BRIEF_LABEL),
    )
    .sort((a, b) => a.number - b.number);
  for (const decision of decisions) {
    const parsed = parseBrief(decision.body);
    if ("missing" in parsed) {
      const fields = parsed.missing
        .map((missing) => `${missing.field} (${missing.reason})`)
        .join("; ");
      skipped.push({
        issue: decision.number,
        reason: `its brief is not readable: ${fields}`,
      });
      continue;
    }
    const view = await readView(context, repo, decision.number);
    if ("error" in view) {
      return view;
    }
    due.push(
      dueOf({
        decision,
        parsed,
        view: view.value,
        owner,
        now,
        graph: graph.value,
      }),
    );
  }
  return { value: { due, skipped } };
}

/** The open issues of the repository, with every issue they are blocked by, as the graph model reads them. */
async function openGraph(
  context: CommandContext,
  repo: string,
): Promise<Result<IssueInput[]>> {
  try {
    return {
      value: await readGraphIssues(context.deps.runner, repo, { kind: "open" }),
    };
  } catch (error) {
    if (error instanceof GraphReadError) {
      return { error: error.message };
    }
    throw error;
  }
}

/** One decision's view: its creation time and each of its comments. */
async function readView(
  context: CommandContext,
  repo: string,
  number: number,
): Promise<Result<View>> {
  const view = await ghJson(context.deps.runner, "issue view", [
    "issue",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "createdAt,comments",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  return {
    value: {
      createdAt: text(obj(view)["createdAt"]),
      comments: entries(obj(view)["comments"]).map((comment) => ({
        login: text(obj(comment["author"])["login"]),
        body: text(comment["body"]),
        at: text(comment["createdAt"]),
      })),
    },
  };
}

/** What one readable decision's rule input is built from. */
interface DueInput {
  readonly decision: IssueInput;
  readonly parsed: { readonly brief: DecisionBrief };
  readonly view: View;
  readonly owner: string;
  readonly now: string;
  readonly graph: readonly IssueInput[];
}

/** The rule's input for one readable decision: the owner's comments, the verdicts on record, and the matcher's reading. */
function dueOf({
  decision,
  parsed,
  view,
  owner,
  now,
  graph,
}: DueInput): DueDecision {
  const { question, recommendation } = parsed.brief;
  return {
    rule: {
      issue: decision.number,
      now,
      postedAt: view.createdAt,
      body: decision.body,
      brief: parsed,
      paused: decision.labels.includes(PAUSED_DECISION_LABEL),
      comments: view.comments
        .filter((comment) => comment.login === owner)
        .map((comment) => ({
          body: comment.body,
          at: comment.at,
          issue: decision.number,
        })),
      matched: matchedBy(`${question}\n${recommendation}`),
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts: view.comments
        .map((comment) => comment.body)
        .filter((body) => parseVerdict(body) !== undefined),
      author: parseWriterMarker(decision.body)?.session ?? "",
    },
    posted: view.comments.map((comment) => comment.body),
    graph,
  };
}
