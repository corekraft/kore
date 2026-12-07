import {
  hasJudgeApproval,
  JudgeError,
  readTrail,
  sendBackStanding,
  summary,
  type Report,
  type Trail,
} from "../judge/index.js";
import { ownerLoginFor } from "./judge-owner.js";
import {
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { challengeCommands } from "./judge-challenge-command.js";
import { approveHelp } from "./judge-approve-help.js";
import {
  FAILED,
  failed,
  prNumber,
  record,
  repoOf,
  reviewersOf,
  checkedPrecheck,
  targetOf,
} from "./judge-shared.js";

const APPROVE_USAGE =
  "Run `harness judge approve <pr> [--json] [--reviewer <login>[,<login>]] [--repo <owner/name>]`.";

function rerunOf(context: CommandContext, pr: number): string {
  const repo = context.options["repo"];
  return typeof repo === "string"
    ? `harness judge approve ${pr} --repo ${repo}`
    : `harness judge approve ${pr}`;
}

interface Standing {
  author: string;
  head: string;
  trail: Trail;
}

const record_ = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const loginOf = (value: unknown): string =>
  text(value)
    .replace(/^app\//, "")
    .replace(/\[bot\]$/, "");

async function gh(
  context: CommandContext,
  root: string,
  args: string[],
  what: string,
  pr: number,
): Promise<string> {
  const done = await context.deps.runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new JudgeError(
      `${what} failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`${rerunOf(context, pr)}\`.`,
    );
  }
  return done.stdout;
}

function parseStanding(stdout: string, pr: number, owner: string): Standing {
  let view: Record<string, unknown>;
  try {
    view = record_(JSON.parse(stdout));
  } catch {
    throw new JudgeError(
      `gh returned unreadable output for PR #${pr}. ${APPROVE_USAGE}`,
    );
  }
  return {
    author: loginOf(record_(view["author"])["login"]),
    head: text(view["headRefOid"]),
    trail: readTrail(stdout, pr, owner),
  };
}

function refuseStanding(trail: Trail, head: string, pr: number): void {
  const sent = sendBackStanding(trail, head);
  if (sent === undefined) {
    return;
  }
  const reason = sent.reason.replace(/\s+/g, " ").trim();
  throw new JudgeError(
    `PR #${pr} was not approved: the judge sent head ${head.slice(0, 7)} back on ${sent.at} with the reason "${reason}", and no approval of that head is newer than it. Approving this head again does not clear that send-back: the judge must judge the head again, on a new head that the writer pushes.`,
  );
}

async function standingOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<Standing> {
  const owner = await ownerLoginFor(context, repo);
  const out = await gh(
    context,
    root,
    [
      "pr",
      "view",
      String(pr),
      "--repo",
      repo,
      "--json",
      "author,headRefOid,reviews,comments",
    ],
    "gh pr view",
    pr,
  );
  return parseStanding(out, pr, owner);
}

function fixAdvice(
  context: CommandContext,
  pr: number,
  repo: string,
  app: boolean,
): string {
  if (app) {
    return `Fix what it reports in ${repo}, then rerun \`${rerunOf(context, pr)}\`.`;
  }
  return `Fix what it reports, or send the change back with \`harness judge send-back ${pr} --reason <why> --category <category>\`.`;
}

function refuseUnverified(
  context: CommandContext,
  report: Report,
  repo: string,
  app: boolean,
): number {
  const { deps, json } = context;
  deps.stdout(
    json
      ? `${JSON.stringify({ ...report, approved: false })}\n`
      : summary(report),
  );
  deps.stderr(
    `PR #${report.pr} was not approved: the precheck did not pass. ${fixAdvice(context, report.pr, repo, app)}\n`,
  );
  return FAILED;
}

function senderLineOf({ deps }: CommandContext): string {
  const line = signedBody(deps.env, "judge approve", "");
  if ("error" in line) {
    throw new JudgeError(line.error);
  }
  return line.body;
}

function assertCanApprove(
  standing: Standing,
  verified: string,
  caller: string,
  pr: number,
  rerun: string,
): void {
  if (standing.head !== verified) {
    throw new JudgeError(
      `The head of PR #${pr} moved from ${verified} to ${standing.head} after the precheck verified it. Rerun \`${rerun}\` to verify the new commit.`,
    );
  }
  if (standing.author === caller) {
    throw new JudgeError(
      `PR #${pr} is authored by ${standing.author}, the login this pane runs as, and nobody approves their own change. Let a different judge identity approve it.`,
    );
  }
}

async function callerOf(
  context: CommandContext,
  root: string,
  pr: number,
): Promise<string> {
  const caller = loginOf(
    (
      await gh(
        context,
        root,
        [
          "api",
          "graphql",
          "--field",
          "query={viewer{login}}",
          "--jq",
          ".data.viewer.login",
        ],
        "gh api graphql viewer",
        pr,
      )
    ).trim(),
  );
  if (caller === "") {
    throw new JudgeError(
      `gh could not report the login this pane runs as. Run \`gh auth status\` to check the pane's GH_TOKEN, then rerun \`${rerunOf(context, pr)}\`.`,
    );
  }
  return caller;
}

async function approveReview(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  body: string,
): Promise<void> {
  await gh(
    context,
    root,
    ["pr", "review", String(pr), "--repo", repo, "--approve", "--body", body],
    "gh pr review",
    pr,
  );
}

async function repositoryOf(
  context: CommandContext,
): Promise<{ repo: string; app: boolean }> {
  if (context.options["repo"] === undefined) {
    return { repo: await repoOf(context), app: false };
  }
  const target = await targetOf(context);
  return { repo: target.repo, app: target.mode === "app" };
}

const appFlag = (app: boolean): [true] | [] => (app ? [true] : []);

async function runApprove(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, APPROVE_USAGE);
    const body = senderLineOf(context);
    const root = await deps.root();
    const { repo, app } = await repositoryOf(context);
    const report = await checkedPrecheck(
      context,
      root,
      repo,
      pr,
      await reviewersOf(context, repo),
      ...appFlag(app),
    );
    await record(context, report, ...appFlag(app));
    const verified = report.head;
    if (!report.ok || verified === undefined || verified === "") {
      return refuseUnverified(context, report, repo, app);
    }
    const caller = await callerOf(context, root, pr);
    const standing = await standingOf(context, root, repo, pr);
    assertCanApprove(standing, verified, caller, pr, rerunOf(context, pr));
    refuseStanding(standing.trail, verified, pr);
    const already = hasJudgeApproval(standing.trail, verified, caller);
    if (!already) {
      await approveReview(context, root, repo, pr, body);
    }
    deps.stdout(
      json
        ? `${JSON.stringify({ pr, approved: true, head: verified, already })}\n`
        : `PR #${pr}: ${already ? "already " : ""}approved at ${verified}\n`,
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const approveCommands: Record<string, Command> = {
  approve: {
    summary:
      "approve a PR's verified head as this pane's identity, if the precheck passes",
    operand: "pr",
    options: { reviewer: "string", ...REPOSITORY_OPTIONS },
    help: approveHelp,
    run: runApprove,
  },
  ...challengeCommands,
};
