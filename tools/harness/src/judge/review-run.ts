import type { Sender } from "../sender/index.js";
import type { PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import { earlierReview, type EarlierReview } from "./review-delta.js";
import { postReview } from "./review-post.js";
import { VERDICT_HEAD_LENGTH } from "./review-verdict.js";
import { readVerdict } from "./review-verdict-read.js";

/** Reviews one head may take before the run gives up: the head moving on every one is a writer still pushing. */
export const MAX_REVIEW_RUNS = 3;

/** Every side effect `review run` has: GitHub through `review post`'s own calls, the pane through `session` tools, the ledger. */
export interface ReviewPorts {
  /** The PR as GitHub has it now. */
  view(pr: number): Promise<PrView>;
  /** Whether the `review-delta` flag is on: a re-review is then briefed with the last verdict and only the change since it. */
  deltaOn(): Promise<boolean>;
  /** `gh pr comment`: the URL of the comment written. */
  comment(pr: number, body: string): Promise<string>;
  /** `session spawn --role principles-review --no-wait`. */
  spawn(name: string, brief: string): Promise<void>;
  /** `session wait`: the Reviewer's outcome. */
  wait(name: string): Promise<{ outcome: "done" | "blocked" }>;
  /** The text the Reviewer answered with, read by its session name. */
  read(name: string): Promise<string>;
  /** Ends the Reviewer's hc terminal: kill, then remove. Called only once wait has returned, done or blocked. */
  close(name: string): Promise<void>;
  /** Appends a review.run event for the PR, with the findings a verdict gave; a failed event is an error. */
  record(pr: number, label: string, findings?: number): Promise<void>;
}

export interface ReviewRunResult {
  pr: number;
  /** The head the verdict names, at the verdict's length. */
  head: string;
  /** Whether this run wrote a comment; false when the identical verdict was already on the head. */
  posted: boolean;
  /** Reviews it took, more than one when the head moved. */
  runs: number;
}

const short = (head: string): string => head.slice(0, VERDICT_HEAD_LENGTH);

/** One line of text: a finding or a reason with its line breaks folded into spaces. */
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * The part of a re-review's brief that names what the last review left and limits the new review to
 * the change since it. The change is read as `git diff` of the earlier head to this head restricted to
 * the files of the PR's own diff, so commits merged in from main never enter it.
 */
function deltaBrief(pr: number, head: string, earlier: EarlierReview): string {
  const found =
    earlier.findings.length === 0
      ? "found no violations"
      : `found ${earlier.findings.length}: ${earlier.findings.map(oneLine).join(" ; ")}`;
  const sentBack =
    earlier.sendBack === undefined
      ? ""
      : ` The judge then sent it back: ${oneLine(earlier.sendBack)}.`;
  return (
    `This is a re-review. The earlier review, at head ${earlier.head}, ${found}.${sentBack} ` +
    `Read only the change since it with \`git diff ${earlier.head} ${short(head)} -- $(gh pr diff ${pr} --name-only)\` ` +
    "(run `git fetch origin` first if a commit is missing). " +
    "Say for each earlier finding whether it is fixed or still present, and put each one still present in your verdict. " +
    "Report new violations only on lines changed since that earlier head: unchanged code was already reviewed. "
  );
}

/**
 * The Reviewer's brief. One line, so no line of it is only a verdict marker, which the
 * reader would take for the Reviewer's own answer. With an earlier review it is a delta brief.
 */
export function reviewerBrief(
  pr: number,
  head: string,
  earlier?: EarlierReview,
): string {
  const finish =
    "Then, as your last action, run `node skills/bin/harness.mjs session report --outcome done --summary - <<'EOF'`, with your verdict lines on the lines after it, then a line that reads EOF; or use --outcome blocked when you cannot review.";
  return (
    `Review PR #${pr} at head ${short(head)} against AGENTS.md as your definition says, ` +
    `reading the change with \`gh pr diff ${pr}\` and the files at that head. ` +
    (earlier === undefined ? "" : deltaBrief(pr, head, earlier)) +
    "Do not post anything and do not run `review post`: a tool posts your verdict. " +
    "End your final report with the verdict on lines of their own: either a line that is only " +
    '"VERDICT: none" when you found no violations, or a line that is only "VERDICT: findings", ' +
    "then each finding on its own line as `file:line | rule | what is wrong | smallest fix`, " +
    'then a line that is only "END VERDICT". ' +
    finish
  );
}

/**
 * Reviews a pull request's head and posts the verdict itself. The head is read once before the
 * Reviewer starts; the verdict is posted only if the head is still that one, and a moved head
 * discards the verdict and reviews again. A pane that ends blocked or with no parsable verdict
 * records a failure and posts nothing.
 */
export class ReviewRun {
  constructor(
    private readonly ports: ReviewPorts,
    private readonly maxRuns: number = MAX_REVIEW_RUNS,
  ) {}

  async run(pr: number, sender: Sender): Promise<ReviewRunResult> {
    const delta = await this.ports.deltaOn();
    for (let runs = 1; runs <= this.maxRuns; runs++) {
      const seen = await this.ports.view(pr);
      const reviewed = seen.headSha;
      const findings = await this.review(
        pr,
        reviewed,
        delta ? earlierReview(seen) : undefined,
      );
      const now = await this.ports.view(pr);
      if (now.headSha !== reviewed) {
        await this.ports.record(pr, `rerun:${short(reviewed)}`);
        continue;
      }
      const done = await postReview(
        { pr, findings, dryRun: false, sender },
        now,
        (body) => this.ports.comment(pr, body),
      );
      await this.ports.record(
        pr,
        `${done.posted ? "posted" : "unchanged"}:${short(reviewed)}`,
        done.count,
      );
      return { pr, head: done.head, posted: done.posted, runs };
    }
    await this.ports.record(pr, "failed:head moved");
    throw new JudgeError(
      `PR #${pr}'s head moved during every review (${this.maxRuns} runs), so no verdict was posted. Wait until the writer has stopped pushing, then rerun \`harness review run ${pr}\`.`,
    );
  }

  /**
   * One Reviewer pane on one head; its findings, or a recorded failure. The pane is ended once its wait has
   * returned (done or blocked). A wait that throws never settled, so it leaves the pane alone.
   */
  private async review(
    pr: number,
    head: string,
    earlier: EarlierReview | undefined,
  ): Promise<string[]> {
    const name = `pr${pr}-reviewer`;
    await this.ports.spawn(name, reviewerBrief(pr, head, earlier));
    await this.ports.record(
      pr,
      earlier === undefined
        ? `started:${short(head)}`
        : `started:${short(head)}:delta:${short(earlier.head)}`,
    );
    const waited = await this.ports.wait(name);
    let text: string;
    try {
      if (waited.outcome === "blocked") {
        await this.ports.record(pr, "failed:blocked");
        throw new JudgeError(
          `The Reviewer for PR #${pr} ended blocked, so no verdict was posted. Read its session ${name}, fix what blocked it, then rerun \`harness review run ${pr}\`.`,
        );
      }
      text = await this.ports.read(name);
    } finally {
      await this.ports.close(name);
    }
    const findings = readVerdict(text);
    if (findings === undefined) {
      await this.ports.record(pr, "failed:no verdict");
      throw new JudgeError(
        `The Reviewer for PR #${pr} ended with no VERDICT block, so nothing was posted. Rerun \`harness review run ${pr}\`; if it repeats, read the Reviewer's definition and brief.`,
      );
    }
    return findings;
  }
}
