import { CommandError, type Runner } from "../runtime/index.js";

export const JUDGE_MODEL = "claude-haiku-5-5";

const PROOF_LOGINS = ["kore-writer"];
const JUDGE_LOGINS = ["kore-judge"];
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const PULL_REQUEST_NUMBER = /^[1-9][0-9]{0,9}$/;
const HEAD_COMMIT = /^[0-9a-f]{40}$/;
const PROOF_LINE = /^Runtime proof of head ([0-9a-f]{40})$/;
const SEND_BACK = "Sent back by the judge: ";
const SENDER_PREFIX = "sender: ";
const NO_IDEA = "Wayfinder judge turn: the pull request names its own slice";

export interface StartJudgeInput {
  readonly pr: string;
  readonly repoRoot: string;
}

export type StartJudgeResult =
  | { readonly started: true; readonly name: string }
  | { readonly started: false; readonly reason: string }
  | { readonly error: string };

interface Comment {
  readonly author?: { readonly login?: string };
  readonly authorAssociation?: string;
  readonly body?: string;
}

interface View {
  readonly state: string;
  readonly head: string;
  readonly comments: readonly Comment[];
}

function trusted(comment: Comment, logins: readonly string[]): boolean {
  const login = comment.author?.login ?? "";
  const association = comment.authorAssociation ?? "";
  return TRUSTED.includes(association) || logins.includes(login);
}

function bodyLines(comment: Comment): string[] {
  return (comment.body ?? "").split(/\r?\n/).map((line) => line.trim());
}

function proves(comment: Comment, head: string): boolean {
  const first = bodyLines(comment)[0] ?? "";
  return trusted(comment, PROOF_LOGINS) && PROOF_LINE.exec(first)?.[1] === head;
}

function sentBack(comment: Comment, head: string): boolean {
  const lines = bodyLines(comment);
  if (lines[0]?.startsWith(SENDER_PREFIX)) {
    lines.shift();
  }
  return (
    trusted(comment, JUDGE_LOGINS) &&
    (lines[0] ?? "").startsWith(SEND_BACK) &&
    lines.includes(`head ${head}`)
  );
}

function parseView(text: string): View | undefined {
  try {
    const parsed = JSON.parse(text) as {
      state?: unknown;
      headRefOid?: unknown;
      comments?: unknown;
    };
    const { state, headRefOid: head, comments } = parsed;
    const headOk = typeof head === "string" && HEAD_COMMIT.test(head);
    return typeof state === "string" && headOk && Array.isArray(comments)
      ? { state, head: head as string, comments: comments as Comment[] }
      : undefined;
  } catch {
    return undefined;
  }
}

async function readView(
  runner: Runner,
  pr: string,
  repoRoot: string,
): Promise<View | { readonly error: string }> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "gh",
      ["pr", "view", pr, "--json", "state,headRefOid,comments"],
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
      error: `gh printed no state or head commit for pull request ${pr}. Run gh pr view ${pr} --json state,headRefOid to see its output. No judge started.`,
    }
  );
}

function refuse(reason: string): StartJudgeResult {
  return { started: false, reason };
}

export async function startJudge(
  input: StartJudgeInput,
  runner: Runner,
): Promise<StartJudgeResult> {
  const { pr, repoRoot } = input;
  if (!PULL_REQUEST_NUMBER.test(pr)) {
    return {
      error: `No pull request named ${JSON.stringify(pr)}. Pass its number, digits only, such as 10153: kore relay judge --pr 10153.`,
    };
  }
  const view = await readView(runner, pr, repoRoot);
  if ("error" in view) {
    return view;
  }
  if (view.state !== "OPEN") {
    return refuse(
      `Pull request ${pr} is ${view.state}, not open. No judge started. A judge starts only on an open pull request.`,
    );
  }
  if (view.comments.some((comment) => sentBack(comment, view.head))) {
    return refuse(
      `Pull request ${pr} already has a send-back by the judge on head ${view.head}. No judge starts again on the same head. Push a new head to judge it again.`,
    );
  }
  if (!view.comments.some((comment) => proves(comment, view.head))) {
    return refuse(
      `Pull request ${pr} has no runtime proof of head ${view.head}. Post a comment whose first line is Runtime proof of head ${view.head}, from an owner, a member, a collaborator or the kore writer app. No judge started.`,
    );
  }
  const name = `judge-${pr}`;
  try {
    await runner.run(
      "node",
      [
        "skills/bin/harness.mjs",
        "session",
        "spawn",
        "--role",
        "judge",
        "--model",
        JUDGE_MODEL,
        "--pr",
        pr,
        "--name",
        name,
        "--no-idea",
        NO_IDEA,
        "--brief",
        pr,
      ],
      { cwd: repoRoot },
    );
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    return {
      error: `harness session spawn did not start ${name}: ${error.message}. No judge started. Correct the cause named above, then run kore relay judge --pr ${pr} again. A name already in use means a live judge: stop it or wait for it to finish first.`,
    };
  }
  return { started: true, name };
}
