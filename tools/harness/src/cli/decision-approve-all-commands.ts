import {
  applyAnswer,
  approvedInputOf,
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
import type { Reported } from "./decision-answer-lines.js";
import { decisionApproveAllHelp } from "./decision-approve-all-help.js";
import { printApprovals, type Approval } from "./decision-approve-all-print.js";
import {
  readComments,
  readEdits,
  readOpenGraph,
  readRepo,
  type Result,
} from "./decision-approve-all-reads.js";
import { approvesOf } from "./decision-approve-all-approves.js";

const FAILED = 1;
const APPROVE_ALL_RERUN = "`harness decision approve-all`";

interface Board {
  readonly edits: readonly BodyEdit[];
  readonly graph: readonly IssueInput[];
  readonly decisions: readonly IssueInput[];
}

interface Session {
  readonly context: CommandContext;
  readonly repo: string;
  readonly owner: string;
  readonly dryRun: boolean;
  readonly board: Board;
  readonly open: Set<number>;
}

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

async function close(
  session: Session,
  action: AnswerClose,
): Promise<Result<Reported>> {
  const report = closedOf(action);
  if (session.dryRun) {
    session.open.delete(action.issue);
    return { value: { ...report, outcome: "would-close" } };
  }
  const done = await applyAnswer(
    session.context.deps.runner,
    {
      repo: session.repo,
      cwd: await session.context.deps.root(),
      rerun: APPROVE_ALL_RERUN,
    },
    action,
  );
  if (!done.ok) {
    return { error: done.error };
  }
  session.open.delete(action.issue);
  return {
    value: {
      ...report,
      outcome: "closed",
      commentUrl: done.commentUrl ?? null,
    },
  };
}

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
  if (repliedSince(comments.value, decision.number, at, session.owner)) {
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
        owner: session.owner,
        comments: comments.value,
        graph: session.board.graph,
        env: session.context.deps.env,
      },
      at,
    ),
  );
  return performed(session, decision.number, action);
}

function unresolvedAt(at: string, message: string): Approval {
  return {
    at,
    listed: [],
    closed: [],
    skipped: 0,
    answers: [],
    unresolved: message,
  };
}

async function approvalAt(
  session: Session,
  at: string,
): Promise<Result<Approval>> {
  const body = bodyAt(session.board.edits, at);
  if (body === undefined) {
    return {
      value: unresolvedAt(
        at,
        `The edit history of #1923 holds no body as it stood at ${at}: no edit was made at or before it, or the edit that held that body has no diff. So the decisions that approve all listed cannot be read. Nothing was approved for it: post a fresh approve all on #1923 to act on the inbox as it stands now.`,
      ),
    };
  }
  const listed = listedDecisionsOf(body);
  if (listed === undefined) {
    return {
      value: unresolvedAt(
        at,
        `#1923 had no decision-inbox block at ${at}, so the approve all at ${at} lists no decision it can act on. Nothing was approved for it: post a fresh approve all once the inbox is written, or check the block's markers with gh issue view 1923.`,
      ),
    };
  }
  const { targets, skipped } = targetsOf(listed, new Set(session.open));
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
    value: {
      at,
      listed,
      closed: skipped,
      skipped: nothing,
      answers,
      unresolved: null,
    },
  };
}

async function boardOf(
  context: CommandContext,
  repo: string,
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
      edits: edits.value,
      graph: graph.value,
      decisions: graph.value.filter((issue) =>
        issue.labels.includes(BRIEF_LABEL),
      ),
    },
  };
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
    const found = await approvesOf(context, repo.value);
    if ("error" in found) {
      return fail(context, found.error, FAILED);
    }
    const { owner, approves } = found.value;
    if (approves.length === 0) {
      printApprovals(context, dryRun, []);
      return 0;
    }
    const board = await boardOf(context, repo.value);
    if ("error" in board) {
      return fail(context, board.error, FAILED);
    }
    const session: Session = {
      context,
      repo: repo.value,
      owner,
      dryRun,
      board: board.value,
      open: new Set(board.value.decisions.map((decision) => decision.number)),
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
    const newest = approvals[approvals.length - 1];
    return newest?.unresolved ? FAILED : 0;
  },
};

export const decisionApproveAllCommands: Record<string, Command> = {
  "approve-all": approveAll,
};
