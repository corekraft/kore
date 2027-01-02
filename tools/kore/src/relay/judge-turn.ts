import { CommandError, type Runner } from "../runtime/index.js";

export const JUDGE_MODEL = "claude-haiku-5-5";

const PROOF_APP_LOGINS = ["kore-writer"];
const TRUSTED_ASSOCIATIONS = ["OWNER", "MEMBER", "COLLABORATOR"];
const PULL_REQUEST_NUMBER = /^[1-9][0-9]{0,9}$/;
const HEAD_COMMIT = /^[0-9a-f]{40}$/;
const PROOF_LINE = /^Runtime proof of head ([0-9a-f]{40})$/;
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
  readonly author?: { readonly login?: unknown };
  readonly authorAssociation?: unknown;
  readonly body?: unknown;
}

interface PullRequestView {
  readonly state: string;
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
      state?: unknown;
      headRefOid?: unknown;
      comments?: unknown;
    };
    const { state, headRefOid: head } = parsed;
    if (
      typeof state !== "string" ||
      typeof head !== "string" ||
      !HEAD_COMMIT.test(head)
    ) {
      return undefined;
    }
    const comments = Array.isArray(parsed.comments) ? parsed.comments : [];
    return { state, head, comments: comments as Comment[] };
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

function judgeBrief(pr: string, head: string): string {
  return `Judge https://github.com/corekraft/kore/pull/${pr} at head ${head}. Read its runtime proof, then merge it or send it back. Do not merge a draft pull request.`;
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
    return {
      started: false,
      reason: `Pull request ${pr} is ${view.state}, not open. No judge started. A judge starts only on an open pull request.`,
    };
  }
  if (!view.comments.some((comment) => provesHead(comment, view.head))) {
    return {
      started: false,
      reason: `Pull request ${pr} has no runtime proof of head ${view.head}. Post a comment whose first line is Runtime proof of head ${view.head}, from an owner, a member, a collaborator or the kore writer app. No judge started.`,
    };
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
        judgeBrief(pr, view.head),
      ],
      { cwd: repoRoot },
    );
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    return {
      error: `harness session spawn did not start ${name}: ${error.message}. No judge started. If a judge of this pull request is live, stop it or wait for it to finish, then run kore relay judge --pr ${pr} again.`,
    };
  }
  return { started: true, name };
}
