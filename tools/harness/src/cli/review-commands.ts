import {
  findingsFrom,
  JudgeError,
  postReview,
  ruleLabels,
  type ReviewPosted,
} from "../judge/index.js";
import {
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { senderFrom } from "../sender/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { targetOf } from "./judge-target.js";
import { ghReviewIo, type ReviewIo } from "./review-gh.js";
import { reviewRunRun } from "./review-run-command.js";
import { sample } from "./review-sample-command.js";

const POST_USAGE =
  "Run `harness review post <pr> --head <40 hex> [--none] [--dry-run] [--json] [--repo owner/name]`, with findings one per line on stdin. Give the 40 hex head that the reviewer read.";

const HEAD_HEX = /^[0-9a-f]{40}$/i;

function headFromFlag(value: string | boolean | undefined, pr: number): string {
  if (value === undefined || value === "") {
    throw new JudgeError(
      `No --head flag. Give the 40 hex head that the reviewer read: rerun \`harness review post ${pr} --head <40 hex>\`.`,
    );
  }
  if (typeof value !== "string" || !HEAD_HEX.test(value)) {
    throw new JudgeError(
      `--head must be 40 hex characters, not "${String(value)}". Give the 40 hex head that the reviewer read: rerun \`harness review post ${pr} --head <40 hex>\`.`,
    );
  }
  return value.toLowerCase();
}

function requirePresentHead(pr: number, named: string, present: string): void {
  if (named.toLowerCase() !== present.toLowerCase()) {
    throw new JudgeError(
      `PR #${pr}'s present head is ${present}, not the named head ${named} that the reviewer read. Nothing was posted. Review the new head ${present}, then rerun \`harness review post ${pr} --head ${present}\`.`,
    );
  }
}

function summaryOf(
  done: ReviewPosted,
  dryRun: boolean,
  repo: string | undefined,
): string {
  const head = repo === undefined ? "" : `head ${done.head} of ${repo}\n`;
  if (dryRun) {
    return `${done.body}\n${head}`;
  }
  const verdict = `principles-review: ${done.verdict} (head ${done.head})`;
  const line = done.posted
    ? `PR #${done.pr}: posted ${verdict} at ${done.url ?? ""}\n`
    : `PR #${done.pr}: ${verdict} is already on this head; nothing posted\n`;
  return `${line}${head}`;
}

export async function reviewPostRun(
  context: CommandContext,
  load: () => Promise<ReviewIo>,
): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, POST_USAGE);
    const head = headFromFlag(context.options["head"], pr);
    const none = context.options["none"] === true;
    const dryRun = context.options["dry-run"] === true;
    const findings = findingsFrom(await deps.stdin(), none);
    const sender = senderFrom(deps.env, "review post");
    if ("error" in sender) {
      throw new JudgeError(sender.error);
    }
    const target =
      context.options["repo"] === undefined
        ? undefined
        : await targetOf(context);
    const io = await load();
    const checked = await io.view(pr);
    requirePresentHead(pr, head, checked.headSha);
    const reviewers = await io.reviewers();
    const present = await io.view(pr);
    requirePresentHead(pr, head, present.headSha);
    const done = await postReview(
      { pr, head, findings, dryRun, sender, reviewers },
      present,
      (body) => io.comment(pr, body),
    );
    if (done.posted && target?.mode !== "app") {
      await io.record(done.pr, done.head, done.count, ruleLabels(findings));
    }
    deps.stdout(
      json
        ? `${JSON.stringify(done)}\n`
        : summaryOf(done, dryRun, target?.repo),
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

const postHelp: CommandHelp = {
  purpose:
    "Posts a principles-review verdict on the PR head the reviewer read, as a comment in the format the judge's precheck reads: the findings, one per line on stdin, or --none for a clean review. --head is required and names the 40 hex head the reviewer read. When it equals the present head, the verdict names that head and posts as before; the command reads the present head again just before posting. It refuses, posts nothing and exits 1 when --head is missing or is not the present head, naming both heads and saying to review the new head, or when the head moves between the check and the post. It posts nothing when the identical verdict is already on that head. With --repo, it posts to the pull request of that repository and prints one head line after the verdict.",
  when: "After a principles-review Reviewer reports on a PR at a named head and the caller holds its findings, so a tool formats and posts the verdict for the head the reviewer read.",
  whenNot:
    "When no Reviewer has run yet, use review run, which runs the Reviewer and posts its verdict itself. Do not write a verdict comment with gh by hand.",
  flags: {
    head: "The 40 hex head of the pull request that the reviewer read, the one the verdict names. Required. The command refuses without it, or when the pull request's present head is another head.",
    none: "Post the clean review, with no violations. Refused when findings also come on stdin, and when stdin is empty without this flag.",
    "dry-run":
      "Print the exact comment that would be posted, sender line first, and post nothing. It still requires --head and refuses a moved head.",
    repo: "The repository the pull request is in, as owner/name. Its verdict is posted there. Omit it for the kore origin. With an app repository (any repository other than the kore origin) the run records no review.run event. With it, the text output ends with a `head <sha> of <repo>` line; --json prints its one object as before.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command: "harness review post 942 --head <40 hex> --none",
      shows:
        "PR 942 gets the clean verdict for the head the reviewer read, or nothing is posted when that verdict is already there",
    },
    {
      command: "harness review post 942 --head <40 hex> --dry-run --none",
      shows:
        "the exact comment the clean verdict would post, with nothing posted",
    },
    {
      command:
        "harness review post 5 --head <40 hex> --none --repo corekraft/undercurrent",
      shows:
        "the clean verdict posted to PR 5 of corekraft/undercurrent, with no ledger event and a head line",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the verdict is posted, already on the head, or printed by --dry-run",
    },
    {
      code: 1,
      meaning:
        "refused: no --head or a --head that is not 40 hex, a --head that is not the present head or a head that moves before the post, no findings and no --none, findings given with --none, a sender the environment cannot name, or gh could not post; stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or a flag with no value",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "posts one comment on the PR's present head, naming the --head the reviewer read, unless the identical verdict is already on it or --dry-run is set; refuses and posts nothing when --head is missing or is not the present head, or the head moves before the post; a comment it posts is recorded as a review.run event at the shared ledger, with the PR, the head, the finding count and the rule labels, never the verdict text; a comment on an app repository named with --repo records no event",
  },
  seeAlso: ["review run", "judge precheck"],
};

export const runHelp: CommandHelp = {
  purpose:
    "Run harness review run <pr> [--repo owner/name] [--json] to review and post on a PR, harness review run --branch <ref> [--json] to review a committed branch against main, or harness review run --worktree <path> [--json] to review that worktree's HEAD. All use the same principles-review pane through session spawn. Branch forms print the verdict and findings, post nothing, and record review.run keyed by the full commit in its branch:<sha> label, except a light change under --pattern with the light-path flag on, which starts no pane and records no event. The PR form retries moving heads up to three times. With --repo naming an app repository (any repository other than the kore origin), the PR form reads that repository's diff and AGENTS.md at the head, posts the verdict there, starts a full review, and records no review.run event. With the review-delta flag on in the local overlay, the PR form briefs a re-review with the last principles-review verdict on an earlier head (its findings and the judge's newest send-back reason) and only the change since that head, read as `git diff <earlier> <head>` limited to the PR's own files so main's merged commits stay out: the Reviewer says whether each earlier finding is fixed or still present and reports new violations only on changed lines. Each posted verdict ends with a review-run line that names the worktree branch, its full HEAD and the bundle commit that ran the review; a run that finds the same verdict with a different review-run line posts again. The brief is a full review with the flag off, with no earlier verdict, when the earlier verdict has no review-run line, when its review-run line names another head than that verdict, or when its bundle is not the harness of the merge base. With the local overlay's marker-known-authors and review-delta flags on, for a pull request given by number, an earlier verdict or send-back counts only from a trusted account; a left-out line is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field. With the review-delta flag on in the local overlay, for a pull request given by number, an earlier verdict counts only from a listed reviewer.",
  when: "Before a writer opens a PR, use --branch HEAD, fix findings and rerun up to MAX_REVIEW_RUNS (3). For an open PR with no principles-review verdict, the orchestrator runs the PR form. The judge pane may not run this command.",
  whenNot:
    "When a Reviewer has already reported and you hold its findings, use review post, which posts them without spawning a pane.",
  flags: {
    branch:
      "Review a committed ref against main; print the verdict without posting a PR comment.",
    worktree:
      "Review HEAD in this worktree against main; print the verdict without posting.",
    repo: "The PR form only: the repository the pull request is in, as owner/name. Its verdict is posted there and its AGENTS.md is the rules. Omit it for the kore origin. Refused with --branch or --worktree.",
    pattern:
      "With --branch or --worktree only: the change's safety pattern. activation is accepted only while the judge-activation flag is on in the local overlay, and refused while it is off. With the light-path flag on and a light pattern (no-behaviour-change or feature-flagged) on a diff that touches no protected path and changes no flag value, no reviewer pane starts and the output says why. Refused with a PR number.",
  },
  operand:
    "The pull request number, a positive whole number; omit with --branch or --worktree.",
  examples: [
    {
      command: "harness review run 942",
      shows:
        "the verdict posted for PR 942's head, with how many reviews it took when the head moved",
    },
    {
      command: "harness review run 5 --repo corekraft/undercurrent",
      shows:
        "the verdict for PR 5 of corekraft/undercurrent, posted to that repository and judged by its own AGENTS.md",
    },
    {
      command: "harness review run --branch HEAD --json",
      shows: "the branch head, verdict and findings without posting anything",
    },
    {
      command: "harness review run --worktree /path/to/worktree",
      shows: "the verdict for that worktree's committed HEAD against main",
    },
    {
      command: "harness review run 942 --json",
      shows: "the result as one JSON object: pr, head, posted and runs",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the verdict is posted for the head, or the identical one was already there",
    },
    {
      code: 1,
      meaning:
        "refused: the Reviewer ended blocked or without a VERDICT block, the head moved in all three reviews, or a session or gh call failed; stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or a flag with no value",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "a light branch skip spawns no pane and appends no event; otherwise it spawns one principles-review pane per review, named pr<N>-reviewer, and closes it once its verdict is read; posts one comment on the PR unless the identical verdict with the same review-run line is already there, and posts again when the review-run line differs; appends a review.run event per review to the shared ledger, labelled started with the head when the pane is launched (started:<head>:delta:<earlier head> for a delta review, so delta and full reviews read apart in harness flow report), then posted or unchanged with the head, rerun when the head moved, or failed when the Reviewer was blocked, gave no verdict, or the head moved every time",
  },
  seeAlso: ["review post", "judge precheck", "session spawn"],
};

export const reviewCommands: Record<string, Command> = {
  post: {
    summary:
      "post a principles-review verdict on the PR head the reviewer read",
    operand: "pr",
    help: postHelp,
    options: {
      head: "string",
      none: "boolean",
      "dry-run": "boolean",
      ...REPOSITORY_OPTIONS,
    },
    run: (context) => reviewPostRun(context, () => ghReviewIo(context)),
  },
  run: {
    summary:
      "review a PR's head, --branch <ref>, or --worktree <path> with a Reviewer pane",
    options: {
      branch: "string",
      worktree: "string",
      pattern: "string",
      ...REPOSITORY_OPTIONS,
    },
    operand: "pr",
    help: runHelp,
    run: reviewRunRun,
  },
  sample,
};
