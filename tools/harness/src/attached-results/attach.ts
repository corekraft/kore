import { CommandError, type Runner } from "../runtime/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import type { AttachedResult } from "./record.js";

export interface AttachPorts {
  runner: Runner;
  env: Readonly<Record<string, string | undefined>>;
  root: string;
  repo: string;
}

const COMMAND = "pr attach";
const FULL_COMMIT = /^[0-9a-f]{40}$/;
const NO_REASON = "gh printed no reason";

function refuseUnlessPullRequest(pr: number): void {
  if (!Number.isInteger(pr) || pr < 1) {
    throw new CommandError(
      `The pull request number must be a whole number above 0, such as 10215; it got ${pr}. Pass the number that \`gh pr view\` shows, then attach the result again.`,
    );
  }
}

function refuseUnlessFullCommit(commit: string): void {
  if (!FULL_COMMIT.test(commit)) {
    throw new CommandError(
      "No full commit in the result. Pass the 40-character hash that `git rev-parse HEAD` prints, not a branch name.",
    );
  }
}

function summaryOf(result: AttachedResult): string {
  const { passed, failed, skipped } = result.counts;
  return [
    `Attached result ${result.result} for ${result.commit}: ${passed} passed, ${failed} failed, ${skipped} skipped.`,
    `Commands: ${result.commands.join("; ")}`,
    `End code: ${result.endCode}.`,
  ].join("\n");
}

function bodyOf(result: AttachedResult): string {
  const record = {
    commit: result.commit,
    commands: result.commands,
    counts: result.counts,
    endCode: result.endCode,
    result: result.result,
  };
  return `${summaryOf(result)}\n\n\`\`\`json\n${JSON.stringify(record, null, 2)}\n\`\`\``;
}

function reasonOf(stderr: string): string {
  return stderr.trim() === "" ? NO_REASON : stderr.trim();
}

interface ListedComment {
  body: string;
  url: string;
}

function commentsOf(stdout: string, pr: number): ListedComment[] {
  let listed: unknown;
  try {
    listed = JSON.parse(stdout);
  } catch {
    throw new CommandError(
      `gh printed the comments of PR #${pr} in a form that is not JSON, so nothing is posted. Run \`gh pr view ${pr} --json comments\` to check it, then attach the result again.`,
    );
  }
  const { comments = [] } = (listed ?? {}) as { comments?: ListedComment[] };
  return comments;
}

async function postedLinkOf(
  ports: AttachPorts,
  pr: number,
  text: string,
): Promise<string | undefined> {
  const listed = await ports.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", ports.repo, "--json", "comments"],
    { cwd: ports.root },
  );
  if (listed.code !== 0) {
    throw new CommandError(
      `gh could not read the comments on PR #${pr}, so nothing is posted: ${reasonOf(listed.stderr)}. Check \`gh auth status\` and the pull request number, then attach the result again.`,
    );
  }
  return commentsOf(listed.stdout, pr).find(
    (comment) => withoutSender(comment.body) === text,
  )?.url;
}

export async function attachResult(
  ports: AttachPorts,
  pr: number,
  result: AttachedResult,
): Promise<string> {
  refuseUnlessPullRequest(pr);
  refuseUnlessFullCommit(result.commit);
  const text = bodyOf(result);
  const signed = signedBody(ports.env, COMMAND, text);
  if ("error" in signed) {
    throw new CommandError(signed.error);
  }
  const posted = await postedLinkOf(ports, pr, text);
  if (posted !== undefined) {
    return posted;
  }
  const done = await ports.runner.run(
    "gh",
    ["pr", "comment", String(pr), "--repo", ports.repo, "--body", signed.body],
    { cwd: ports.root },
  );
  if (done.code !== 0) {
    throw new CommandError(
      `GitHub refused the attached result on PR #${pr}, so nothing is attached: ${reasonOf(done.stderr)}. Check \`gh auth status\` and the pull request number, then attach the result again.`,
    );
  }
  return done.stdout.trim();
}
