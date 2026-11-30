// `decision approve-all [--dry-run] [--json]` (plan 18, #2260): approves each open decision the decision inbox listed
// when an untagged approve all on #1923 was written, read from the body's edit history. A decision added later is
// never touched; a closed one is skipped; a tagged approve all does nothing. The rules are decision/approve-all.ts;
// this file reads what they need, closes through applyAnswer, and prints. --dry-run writes nothing.
import {
  applyAnswer,
  approvedInputOf,
  approveAllsOf,
  bodyAt,
  BRIEF_LABEL,
  decideAnswer,
  listedDecisionsOf,
  PAUSED_DECISION_LABEL,
  parseBrief,
  repliedSince,
  targetsOf,
  type AnswerAction,
  type AnswerClose,
  type BodyEdit,
} from "../decision/index.js";
import type { IssueInput } from "../plan/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { lineOf, type Reported } from "./decision-answer-lines.js";
import { decisionApproveAllHelp } from "./decision-approve-all-help.js";
import {
  readComments,
  readEdits,
  readOpenGraph,
  readOwnerItems,
  readRepo,
  type Result,
} from "./decision-approve-all-reads.js";

const FAILED = 1;

/** One approve all as the command reports it: its time, the decisions its inbox listed, and what became of them. */
interface Approval {
  readonly at: string;
  readonly listed: readonly number[];
  /** Listed decisions no longer open, so skipped without being read. */
  readonly closed: readonly number[];
  /** Decisions with nothing to act on (no brief), counted without a line. */
  readonly skipped: number;
  readonly answers: readonly Reported[];
}

/** What every approve all is resolved against: the owner-items body and its history, and the open issues. */
interface Board {
  readonly body: string;
  readonly edits: readonly BodyEdit[];
  readonly graph: readonly IssueInput[];
  /** The open issues carrying the decision brief label, in ascending order. */
  readonly decisions: readonly IssueInput[];
}

/** One run's inputs: the context it prints through, the repository it names, whether it writes, and its board. */
interface Session {
  readonly context: CommandContext;
  readonly repo: string;
  readonly dryRun: boolean;
  readonly board: Board;
}

/** Prints a refusal as the command's message, plus a JSON object first under --json. */
function fail(
  { json, deps }: CommandContext,
  message: string,
  code: number,
): number {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

/** The issue numbers as #n, in the order given, or none when there are none. */
function refsOf(numbers: readonly number[]): string {
  return numbers.length === 0
    ? "none"
    : numbers.map((number) => `#${number}`).join(", ");
}

/** The report of a close the command makes, or would make under --dry-run: completed, with the labels it changes. */
function closedOf(action: AnswerClose) {
  return {
    issue: action.issue,
    closedAs: "completed" as const,
    comment: action.comment ?? null,
    dependents: action.dependents,
    ready: action.ready,
    triaged: [] as number[],
    remove: action.resume === true ? [PAUSED_DECISION_LABEL] : [],
    triageAdd: [] as string[],
    triageRemove: [] as string[],
  };
}

/** Closes one decision through applyAnswer, or reports the close it would make under --dry-run. */
async function close(
  session: Session,
  action: AnswerClose,
): Promise<Result<Reported>> {
  const report = closedOf(action);
  if (session.dryRun) {
    return { value: { ...report, outcome: "would-close" } };
  }
  const done = await applyAnswer(
    session.context.deps.runner,
    { repo: session.repo, cwd: await session.context.deps.root() },
    action,
  );
  if (!done.ok) {
    return { error: done.error };
  }
  return {
    value: {
      ...report,
      outcome: "closed",
      commentUrl: done.commentUrl ?? null,
    },
  };
}

/**
 * What one decision's answer does with an approve all. Only a close is performed. An answer that is not an approve
 * is reported and left as it is; a decision with nothing to act on is counted without a line.
 */
async function performed(
  session: Session,
  issue: number,
  action: AnswerAction,
): Promise<Result<Reported | undefined>> {
  switch (action.outcome) {
    case "close":
      return close(session, action);
    case "none":
      return { value: undefined };
    case "refused":
      return { value: { issue, outcome: "refused", reason: action.reason } };
    case "not-handled":
      return {
        value: { issue, outcome: "not-handled", message: action.message },
      };
    default:
      return {
        value: {
          issue,
          outcome: "refused",
          reason: `its latest answer is not an approve, so approve all leaves #${issue} as it is`,
        },
      };
  }
}

/** The approve all's approve on one open decision, read through its own comments; undefined when it has nothing to act on. */
async function approveOne(
  session: Session,
  decision: IssueInput,
  at: string,
): Promise<Result<Reported | undefined>> {
  const comments = await readComments(
    session.context,
    session.repo,
    decision.number,
  );
  if ("error" in comments) {
    return comments;
  }
  if (repliedSince(comments.value, decision.number, at)) {
    return {
      value: {
        issue: decision.number,
        outcome: "not-handled",
        message: `the owner replied after the approve all at ${at}, so that reply answers it and the approve all leaves it open.`,
      },
    };
  }
  const parsed = parseBrief(decision.body);
  const action = decideAnswer(
    approvedInputOf(
      {
        issue: decision.number,
        state: "open",
        brief: "brief" in parsed ? parsed.brief : undefined,
        comments: comments.value,
        graph: session.board.graph,
        env: session.context.deps.env,
      },
      at,
    ),
  );
  return performed(session, decision.number, action);
}

/** Resolves one approve all to the decisions its inbox listed at its time, and approves each one still open. */
async function approvalAt(
  session: Session,
  at: string,
): Promise<Result<Approval>> {
  const body = bodyAt(session.board.body, session.board.edits, at);
  if (body === undefined) {
    return {
      error: `The edit history of #1923 does not hold its body as it stood at ${at}, so the decisions that approve all listed cannot be read. Nothing was approved for it: post a fresh approve all on #1923 to act on the inbox as it stands now.`,
    };
  }
  const listed = listedDecisionsOf(body);
  if (listed === undefined) {
    return {
      error: `#1923 had no decision-inbox block at ${at}, so the approve all at ${at} lists no decision it can act on. Nothing was approved for it: post a fresh approve all once the inbox is written, or check the block's markers with gh issue view 1923.`,
    };
  }
  const { targets, skipped } = targetsOf(
    listed,
    new Set(session.board.decisions.map((decision) => decision.number)),
  );
  const answers: Reported[] = [];
  let nothing = 0;
  for (const decision of session.board.decisions.filter((open) =>
    targets.includes(open.number),
  )) {
    const reported = await approveOne(session, decision, at);
    if ("error" in reported) {
      return reported;
    }
    if (reported.value === undefined) {
      nothing += 1;
    } else {
      answers.push(reported.value);
    }
  }
  return {
    value: { at, listed, closed: skipped, skipped: nothing, answers },
  };
}

/** The board an approve all is resolved against: the edit history and the open issues, read from gh. */
async function boardOf(
  context: CommandContext,
  repo: string,
  body: string,
): Promise<Result<Board>> {
  const edits = await readEdits(context, repo);
  if ("error" in edits) {
    return edits;
  }
  const graph = await readOpenGraph(context, repo);
  if ("error" in graph) {
    return graph;
  }
  return {
    value: {
      body,
      edits: edits.value,
      graph: graph.value,
      decisions: graph.value.filter((issue) =>
        issue.labels.includes(BRIEF_LABEL),
      ),
    },
  };
}

/** Prints the approve alls: one JSON object under --json, else a header per approve all and a line per decision it acted on. */
function printApprovals(
  context: CommandContext,
  dryRun: boolean,
  approvals: readonly Approval[],
): void {
  const { deps, json } = context;
  if (json) {
    deps.stdout(`${JSON.stringify({ dryRun, approvals })}\n`);
    return;
  }
  if (approvals.length === 0) {
    deps.stdout("No untagged approve all on #1923 to act on.\n");
  }
  for (const approval of approvals) {
    deps.stdout(
      `Approve all at ${approval.at}: listed ${refsOf(approval.listed)}; no longer open, skipped ${refsOf(approval.closed)}.\n`,
    );
    for (const report of approval.answers) {
      deps[report.outcome === "refused" ? "stderr" : "stdout"](
        `${lineOf(report)}\n`,
      );
    }
  }
}

const approveAll: Command = {
  summary:
    "resolve each untagged approve all on #1923 to the open decisions its decision inbox listed when it was written, read from the body's edit history, and approve each; a decision added to the inbox later is not touched, a closed one is skipped, and a tagged approve all does nothing; --dry-run decides and prints, writing nothing",
  options: { "dry-run": "boolean" },
  help: decisionApproveAllHelp,
  async run(context) {
    const dryRun = context.options["dry-run"] === true;
    const repo = await readRepo(context);
    if ("error" in repo) {
      return fail(context, repo.error, FAILED);
    }
    const owner = await readOwnerItems(context, repo.value);
    if ("error" in owner) {
      return fail(context, owner.error, FAILED);
    }
    const approves = approveAllsOf(owner.value.comments);
    if (approves.length === 0) {
      printApprovals(context, dryRun, []);
      return 0;
    }
    const board = await boardOf(context, repo.value, owner.value.body);
    if ("error" in board) {
      return fail(context, board.error, FAILED);
    }
    const session: Session = {
      context,
      repo: repo.value,
      dryRun,
      board: board.value,
    };
    const approvals: Approval[] = [];
    for (const approve of approves) {
      const approval = await approvalAt(session, approve.at);
      if ("error" in approval) {
        return fail(context, approval.error, FAILED);
      }
      approvals.push(approval.value);
    }
    printApprovals(context, dryRun, approvals);
    const refused = approvals.some((approval) =>
      approval.answers.some((report) => report.outcome === "refused"),
    );
    return refused ? FAILED : 0;
  },
};

/** The approve all command, merged into the owner-facing decision group. */
export const decisionApproveAllCommands: Record<string, Command> = {
  "approve-all": approveAll,
};
