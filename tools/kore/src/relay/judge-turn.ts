import { CommandError, type Runner } from "../runtime/index.js";
import { startTurn, type TurnStarted } from "./start-turn.js";

export const JUDGE_MODEL = "claude-haiku-5-5";
export const JUDGE_PROGRAM = ["claude", "--agent", "judge"] as const;
const PROOF_APP_LOGINS = ["kore-writer"];
const TRUSTED_ASSOCIATIONS = ["OWNER", "MEMBER", "COLLABORATOR"];
const PULL_REQUEST = /^[1-9][0-9]{0,9}$/;
const HEAD_COMMIT = /^[0-9a-f]{40}$/;
const PROOF_LINE = /^Runtime proof of head ([0-9a-f]{40})$/;

export interface StartJudgeInput {
  readonly pr: string;
  readonly repoRoot: string;
}

export type StartJudgeResult =
  | { readonly started: true; readonly turn: TurnStarted }
  | { readonly started: false; readonly reason: string }
  | { readonly error: string };

interface Comment {
  readonly author?: { readonly login?: unknown };
  readonly authorAssociation?: unknown;
  readonly body?: unknown;
}

interface PullRequestView {
  readonly head: string;
  readonly comments: readonly Comment[];
}

function provesHead(comment: Comment, head: string): boolean {
  const trusted =
    TRUSTED_ASSOCIATIONS.includes(String(comment.authorAssociation)) ||
    PROOF_APP_LOGINS.includes(String(comment.author?.login));
  const firstLine = String(comment.body ?? "").split(/\r?\n/, 1)[0] ?? "";
  return trusted && PROOF_LINE.exec(firstLine.trim())?.[1] === head;
}

function parseView(text: string): PullRequestView | undefined {
  try {
    const parsed = JSON.parse(text) as {
      headRefOid?: unknown;
      comments?: unknown;
    };
    const head = parsed.headRefOid;
    if (typeof head !== "string" || !HEAD_COMMIT.test(head)) {
      return undefined;
    }
    const comments = Array.isArray(parsed.comments) ? parsed.comments : [];
    return { head, comments: comments as Comment[] };
  } catch {
    return undefined;
  }
}

async function readView(
  runner: Runner,
  pr: string,
  repoRoot: string,
): Promise<PullRequestView | { readonly error: string }> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "gh",
      ["pr", "view", pr, "--json", "comments,headRefOid"],
      { cwd: repoRoot },
    ));
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    return {
      error: `gh could not read pull request ${pr}: ${error.message}. No judge started. Check that gh pr view ${pr} works, then run kore relay judge --pr ${pr} again.`,
    };
  }
  return (
    parseView(stdout) ?? {
      error: `gh printed no head commit for pull request ${pr}. Run gh pr view ${pr} --json headRefOid to see its output. No judge started.`,
    }
  );
}

function judgePacket(pr: string, head: string): string {
  return `Judge https://github.com/corekraft/kore/pull/${pr} at head ${head}. Read its runtime proof, then merge it or send it back. Do not merge a draft pull request.`;
}

export async function startJudge(
  input: StartJudgeInput,
  runner: Runner,
): Promise<StartJudgeResult> {
  const { pr, repoRoot } = input;
  if (!PULL_REQUEST.test(pr)) {
    return {
      error: `No pull request named ${JSON.stringify(pr)}. Pass its number, digits only, such as 10153: kore relay judge --pr 10153.`,
    };
  }
  const view = await readView(runner, pr, repoRoot);
  if ("error" in view) {
    return view;
  }
  if (!view.comments.some((comment) => provesHead(comment, view.head))) {
    return {
      started: false,
      reason: `Pull request ${pr} has no runtime proof of head ${view.head}. Post a comment whose first line is Runtime proof of head ${view.head}, from an owner, a member, a collaborator or the kore writer app. No judge started.`,
    };
  }
  const turn = await startTurn(
    {
      slice: `judge-${pr}`,
      model: JUDGE_MODEL,
      packet: judgePacket(pr, view.head),
      program: JUDGE_PROGRAM,
      repoRoot,
    },
    runner,
  );
  return "error" in turn ? turn : { started: true, turn };
}
