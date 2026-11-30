// `decision answer [--dry-run] [--json]` (plan 18, #2256): acts on the owner's latest classified reply on
// every open shape:decision issue. approve and option <X> close the issue with a sender-lined comment
// naming the outcome, the issues it unblocks and those now ready. A hold adds decision:one-way-wait and a
// question adds decision:paused, and both leave the issue open. Any other reply (free text, approve all)
// is reported as not handled yet, and on a paused decision also lifts the pause. A decision whose answer is already on it closes with no new comment, so a rerun posts
// nothing twice, unless the owner has replied since that answer. --dry-run decides and prints what it
// would do, and writes nothing.
import {
  applyAnswer,
  BRIEF_LABEL,
  decideAnswer,
  PAUSED_DECISION_LABEL,
  parseBrief,
  READY_LABEL,
  TRIAGE_LABEL,
  type AnswerAction,
  type AnswerComment,
  type AnswerLabels,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { decisionAnswerHelp } from "./decision-answer-help.js";
import {
  lineOf,
  type ClosedAs,
  type Reported,
} from "./decision-answer-lines.js";

const FAILED = 1;

/** A value, or the message of the gh read or write that failed. */
type Result<T> = { readonly value: T } | { readonly error: string };

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];

/** Prints an expected failure as the command's message, plus a JSON object first under --json. */
function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

/** The repository's name, read from gh. */
async function repoName(context: CommandContext): Promise<Result<string>> {
  const view = await ghJson(context.deps.runner, "repo view", [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  return { value: text(obj(view)["nameWithOwner"]) };
}

/** The graph of every open issue: the unblock counter needs each dependent, so the reader reads them all. */
async function openGraph(
  context: CommandContext,
  repo: string,
): Promise<Result<IssueInput[]>> {
  try {
    return {
      value: await readGraphIssues(context.deps.runner, repo, {
        kind: "open",
      }),
    };
  } catch (error) {
    if (error instanceof GraphReadError) {
      return { error: error.message };
    }
    throw error;
  }
}

/** The open shape:decision issues, in ascending order: the decisions a reply can answer. */
function decisionsOf(graph: readonly IssueInput[]): IssueInput[] {
  return graph
    .filter(
      (issue) => issue.state === "open" && issue.labels.includes(BRIEF_LABEL),
    )
    .sort((a, b) => a.number - b.number);
}

/** The comments on one decision, as decideAnswer reads them. */
async function readComments(
  context: CommandContext,
  repo: string,
  number: number,
): Promise<Result<AnswerComment[]>> {
  const issue = await ghJson(context.deps.runner, "issue view", [
    "issue",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "comments",
  ]);
  if (typeof issue === "string") {
    return { error: issue };
  }
  return {
    value: entries(obj(issue)["comments"]).map((comment) => ({
      body: text(comment["body"]),
      at: text(comment["createdAt"]),
    })),
  };
}

/** What decideAnswer decides for one decision: its brief, its comments, and the graph it unblocks through. */
async function decide(
  context: CommandContext,
  repo: string,
  graph: readonly IssueInput[],
  decision: IssueInput,
): Promise<Result<AnswerAction>> {
  const comments = await readComments(context, repo, decision.number);
  if ("error" in comments) {
    return comments;
  }
  const parsed = parseBrief(decision.body);
  return {
    value: decideAnswer({
      issue: decision.number,
      state: decision.state,
      brief: "brief" in parsed ? parsed.brief : undefined,
      comments: comments.value,
      graph,
      env: context.deps.env,
    }),
  };
}

/** Labels a hold or a question through applyAnswer, or reports the labels and comment it would write under --dry-run. */
async function labelled(
  context: CommandContext,
  repo: string,
  dryRun: boolean,
  issue: number,
  action: AnswerLabels,
): Promise<Result<Reported>> {
  const { message, add, remove } = action;
  if (dryRun) {
    return {
      value: {
        issue,
        outcome: "would-label",
        add,
        remove,
        comment: action.comment ?? null,
        note: action.note ?? null,
      },
    };
  }
  const done = await applyAnswer(
    context.deps.runner,
    { repo, cwd: await context.deps.root() },
    action,
  );
  if (!done.ok) {
    return { error: done.error };
  }
  return {
    value: {
      issue,
      outcome: "labelled",
      message,
      add,
      remove,
      commentUrl: done.commentUrl ?? null,
    },
  };
}

/** Closes one decision through applyAnswer, or reports what it would do under --dry-run. */
async function act(
  context: CommandContext,
  repo: string,
  dryRun: boolean,
  issue: number,
  action: Exclude<AnswerAction, { outcome: "none" }>,
): Promise<Result<Reported>> {
  if (action.outcome === "not-handled") {
    return {
      value: { issue, outcome: "not-handled", message: action.message },
    };
  }
  if (action.outcome === "refused") {
    return { value: { issue, outcome: "refused", reason: action.reason } };
  }
  if (action.outcome === "labels") {
    return labelled(context, repo, dryRun, issue, action);
  }
  // A reject closes as not planned and reports the direct dependents it sent to triage; an approve or option closes as completed.
  const closedAs: ClosedAs =
    action.outcome === "reject" ? "not planned" : "completed";
  const triaged = action.outcome === "reject" ? action.direct : [];
  // The labels the close changes: decision:paused when it lifts a pause, and a reject's triage labels when it sent any.
  const closed = {
    issue,
    closedAs,
    comment: action.comment ?? null,
    dependents: action.dependents,
    ready: action.outcome === "close" ? action.ready : [],
    triaged,
    remove: action.resume === true ? [PAUSED_DECISION_LABEL] : [],
    triageAdd: triaged.length > 0 ? [TRIAGE_LABEL] : [],
    triageRemove: triaged.length > 0 ? [READY_LABEL] : [],
  };
  if (dryRun) {
    return { value: { ...closed, outcome: "would-close" } };
  }
  const done = await applyAnswer(
    context.deps.runner,
    { repo, cwd: await context.deps.root() },
    action,
  );
  if (!done.ok) {
    return { error: done.error };
  }
  return {
    value: {
      ...closed,
      outcome: "closed",
      commentUrl: done.commentUrl ?? null,
    },
  };
}

/** The answers the open decisions yield, in ascending order: a decision with nothing to act on is counted as skipped. */
async function answerAll(
  context: CommandContext,
  repo: string,
  graph: readonly IssueInput[],
  dryRun: boolean,
): Promise<Result<{ reports: Reported[]; skipped: number }>> {
  const reports: Reported[] = [];
  let skipped = 0;
  for (const decision of decisionsOf(graph)) {
    const action = await decide(context, repo, graph, decision);
    if ("error" in action) {
      return action;
    }
    if (action.value.outcome === "none") {
      skipped += 1;
      continue;
    }
    const report = await act(
      context,
      repo,
      dryRun,
      decision.number,
      action.value,
    );
    if ("error" in report) {
      return report;
    }
    reports.push(report.value);
  }
  return { value: { reports, skipped } };
}

/** Prints the answers: one JSON object under --json, else one line each, with a refusal on stderr. */
function printAnswers(
  context: CommandContext,
  dryRun: boolean,
  answered: { reports: Reported[]; skipped: number },
): void {
  const { deps, json } = context;
  if (json) {
    deps.stdout(
      `${JSON.stringify({ dryRun, answers: answered.reports, skipped: answered.skipped })}\n`,
    );
    return;
  }
  if (answered.reports.length === 0) {
    deps.stdout("No open shape:decision issue has an owner reply to act on.\n");
  }
  for (const report of answered.reports) {
    if (report.outcome === "refused") {
      deps.stderr(`${lineOf(report)}\n`);
    } else {
      deps.stdout(`${lineOf(report)}\n`);
    }
  }
}

const answer: Command = {
  summary:
    "act on the owner's latest reply on each open shape:decision issue: approve or option <X> closes it with a sender-lined comment naming what it unblocks; reject closes it as not planned and sends its direct dependents to triage; hold makes it a one-way wait (decision:one-way-wait) and question pauses its default (decision:paused), both left open; --dry-run decides and prints, writing nothing",
  options: { "dry-run": "boolean" },
  help: decisionAnswerHelp,
  async run(context) {
    const dryRun = context.options["dry-run"] === true;
    const repo = await repoName(context);
    if ("error" in repo) {
      return fail(context, repo.error, FAILED);
    }
    const graph = await openGraph(context, repo.value);
    if ("error" in graph) {
      return fail(context, graph.error, FAILED);
    }
    const answered = await answerAll(context, repo.value, graph.value, dryRun);
    if ("error" in answered) {
      return fail(context, answered.error, FAILED);
    }
    printAnswers(context, dryRun, answered.value);
    const refused = answered.value.reports.some(
      (report) => report.outcome === "refused",
    );
    return refused ? FAILED : 0;
  },
};

/** The answer command, merged into the owner-facing decision group. */
export const decisionAnswerCommands: Record<string, Command> = {
  answer,
};
