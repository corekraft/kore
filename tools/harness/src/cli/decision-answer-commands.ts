import {
  applyAnswer,
  BRIEF_LABEL,
  PAUSED_DECISION_LABEL,
  READY_LABEL,
  TRIAGE_LABEL,
  type AnswerAction,
  type AnswerLabels,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import {
  answerFlagsOf,
  decideOne,
  repoName,
  scopeOf,
  trustedBodiesPort,
  type AnswerFlags,
  type AnswerScope,
  type Result,
} from "./decision-answer-decide.js";
import { decisionAnswerHelp } from "./decision-answer-help.js";
import { spawnedOf } from "./decision-answer-spawned.js";
import {
  lineOf,
  type ClosedAs,
  type Reported,
} from "./decision-answer-lines.js";

const FAILED = 1;

interface ActScope {
  readonly repo: string;
  readonly trustedBodies: ReturnType<typeof trustedBodiesPort>;
}

function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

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

function decisionsOf(graph: readonly IssueInput[]): IssueInput[] {
  return graph
    .filter(
      (issue) => issue.state === "open" && issue.labels.includes(BRIEF_LABEL),
    )
    .sort((a, b) => a.number - b.number);
}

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

async function act(
  context: CommandContext,
  { repo, trustedBodies }: ActScope,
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
  if (action.outcome === "spawn") {
    const cwd = await context.deps.root();
    return spawnedOf(context.deps, { repo, cwd }, dryRun, action);
  }
  const closedAs: ClosedAs =
    action.outcome === "reject" ? "not planned" : "completed";
  const triaged = action.outcome === "reject" ? action.direct : [];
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
    {
      repo,
      cwd: await context.deps.root(),
      ...(trustedBodies === undefined ? {} : { trustedBodies }),
    },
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

async function answerAll(
  context: CommandContext,
  scope: AnswerScope,
  graph: readonly IssueInput[],
  dryRun: boolean,
  flags: AnswerFlags,
): Promise<Result<{ reports: Reported[]; skipped: number }>> {
  const reports: Reported[] = [];
  let skipped = 0;
  const trustedBodies = trustedBodiesPort(context, scope.repo, flags.trust);
  for (const decision of decisionsOf(graph)) {
    const action = await decideOne(context, scope, graph, decision, flags);
    if ("error" in action) {
      return action;
    }
    if (action.value.outcome === "none") {
      skipped += 1;
      continue;
    }
    const report = await act(
      context,
      { repo: scope.repo, trustedBodies },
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
    "act on the owner's latest reply on each open shape:decision issue: approve or option <X> closes it with a sender-lined comment naming what it unblocks; reject closes it as not planned and sends its direct dependents to triage; hold makes it a one-way wait (decision:one-way-wait) and question pauses its default (decision:paused), both left open; with decision-free-text-readback on, free text with no reading starts one researcher to read it back, and a rerun starts no second one, open or closed; --dry-run decides and prints, writing nothing",
  options: { "dry-run": "boolean" },
  help: decisionAnswerHelp,
  async run(context) {
    const dryRun = context.options["dry-run"] === true;
    const repo = await repoName(context);
    if ("error" in repo) {
      return fail(context, repo.error, FAILED);
    }
    const scope = await scopeOf(context, repo.value);
    if ("error" in scope) {
      return fail(context, scope.error, FAILED);
    }
    const graph = await openGraph(context, repo.value);
    if ("error" in graph) {
      return fail(context, graph.error, FAILED);
    }
    let flags: Awaited<ReturnType<typeof answerFlagsOf>>;
    try {
      flags = await answerFlagsOf(context);
    } catch (error) {
      if (error instanceof FlagError) {
        return fail(context, error.message, FAILED);
      }
      throw error;
    }
    if ("error" in flags) {
      return fail(context, flags.error, FAILED);
    }
    const answered = await answerAll(
      context,
      scope.value,
      graph.value,
      dryRun,
      flags,
    );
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

export const decisionAnswerCommands: Record<string, Command> = {
  answer,
};
