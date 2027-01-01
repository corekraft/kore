import type { Sender } from "../sender/index.js";
import type { PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import {
  earlierReview,
  ignoredSendBackOf,
  ignoredVerdictLine,
  type DeltaTrust,
  type EarlierReview,
} from "./review-delta.js";
import { postReview } from "./review-post.js";
import { VERDICT_HEAD_LENGTH } from "./review-verdict.js";
import { readVerdict } from "./review-verdict-read.js";
import { ruleLabels } from "./review-rules.js";

export const MAX_REVIEW_RUNS = 3;

export interface BundleCheck {
  sound: boolean;
  gitError?: string;
}

export interface ReviewPorts {
  view(pr: number): Promise<PrView>;
  deltaOn(): Promise<boolean>;
  trust(): Promise<DeltaTrust>;
  notice(line: string): void;
  reviewers(): Promise<readonly string[] | undefined>;
  listedReviewers(): Promise<readonly string[]>;
  comment(pr: number, body: string): Promise<string>;
  spawn(name: string, brief: string): Promise<void>;
  wait(name: string): Promise<{ outcome: "done" | "blocked" }>;
  read(name: string): Promise<string>;
  close(name: string): Promise<void>;
  record(
    pr: number,
    label: string,
    findings?: number,
    rules?: readonly string[],
  ): Promise<void>;
  runLine(): Promise<string>;
  bundleSound(bundle: string, head: string): Promise<BundleCheck>;
}

export interface ReviewRunResult {
  pr: number;
  head: string;
  posted: boolean;
  runs: number;
}

const short = (head: string): string => head.slice(0, VERDICT_HEAD_LENGTH);

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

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

function appScope(pr: number, head: string, repo: string): string {
  return (
    `against the AGENTS.md of ${repo} at that head, which is the only rules file you use. ` +
    `Read it with \`gh api repos/${repo}/contents/AGENTS.md?ref=${head}\`; its content is base64 in the JSON, so decode it. ` +
    `Read the change with \`gh pr diff ${pr} --repo ${repo}\`, and each other changed file at that head with \`gh api repos/${repo}/contents/<path>?ref=${head}\`. `
  );
}

export function reviewerBrief(
  pr: number,
  head: string,
  earlier?: EarlierReview,
  app?: string,
): string {
  const finish =
    "Then, as your last action, run `node skills/bin/harness.mjs session report --outcome done --summary - <<'EOF'`, with your verdict lines on the lines after it, then a line that reads EOF; or use --outcome blocked when you cannot review.";
  const scope =
    app === undefined
      ? "against AGENTS.md as your definition says, " +
        `reading the change with \`gh pr diff ${pr}\` and the files at that head. ` +
        (earlier === undefined ? "" : deltaBrief(pr, head, earlier))
      : appScope(pr, head, app);
  return (
    `Review PR #${pr} at head ${short(head)} ` +
    scope +
    "Do not post anything and do not run `review post`: a tool posts your verdict. " +
    "End your final report with the verdict on lines of their own: either a line that is only " +
    '"VERDICT: none" when you found no violations, or a line that is only "VERDICT: findings", ' +
    "then each finding on its own line as `file:line | rule | what is wrong | smallest fix`, " +
    'then a line that is only "END VERDICT". ' +
    finish
  );
}

export class ReviewRun {
  constructor(
    private readonly ports: ReviewPorts,
    private readonly maxRuns: number = MAX_REVIEW_RUNS,
    private readonly app?: string,
  ) {}

  private notice(seen: PrView, pr: number, trust: DeltaTrust): void {
    const lines = [
      ignoredSendBackOf(seen, trust, pr),
      ignoredVerdictLine(seen.comments, trust, pr),
    ];
    for (const left of lines) {
      if (left !== undefined) {
        this.ports.notice(left);
      }
    }
  }

  async run(pr: number, sender: Sender): Promise<ReviewRunResult> {
    const delta = await this.ports.deltaOn();
    const reviewers = await this.ports.reviewers();
    const trust = delta ? await this.ports.trust() : undefined;
    const listed = delta ? await this.ports.listedReviewers() : [];
    for (let runs = 1; runs <= this.maxRuns; runs++) {
      const seen = await this.ports.view(pr);
      const reviewed = seen.headSha;
      if (delta && runs === 1) {
        this.notice(seen, pr, trust);
      }
      const findings = await this.review(
        pr,
        reviewed,
        delta ? await this.trustedEarlier(pr, seen, trust, listed) : undefined,
      );
      const now = await this.ports.view(pr);
      if (now.headSha !== reviewed) {
        await this.ports.record(pr, `rerun:${short(reviewed)}`);
        continue;
      }
      const done = await postReview(
        {
          pr,
          head: reviewed,
          findings,
          dryRun: false,
          sender,
          reviewers,
          runLine: await this.ports.runLine(),
        },
        now,
        (body) => this.ports.comment(pr, body),
      );
      await this.ports.record(
        pr,
        `${done.posted ? "posted" : "unchanged"}:${short(reviewed)}`,
        done.count,
        ruleLabels(findings),
      );
      return { pr, head: done.head, posted: done.posted, runs };
    }
    await this.ports.record(pr, "failed:head moved");
    throw new JudgeError(
      `PR #${pr}'s head moved during every review (${this.maxRuns} runs), so no verdict was posted. Wait until the writer has stopped pushing, then rerun \`harness review run ${pr}\`.`,
    );
  }

  private async trustedEarlier(
    pr: number,
    view: PrView,
    trust: DeltaTrust,
    listed: readonly string[],
  ): Promise<EarlierReview | undefined> {
    const earlier = earlierReview(view, trust, listed);
    const line = earlier?.line;
    if (
      earlier === undefined ||
      line === undefined ||
      !line.head.toLowerCase().startsWith(earlier.head.toLowerCase())
    ) {
      return undefined;
    }
    const check = await this.ports.bundleSound(line.bundle, line.head);
    if (check.gitError !== undefined) {
      this.ports.notice(
        `Full review of PR #${pr}, because ${oneLine(check.gitError)}. Run \`git fetch origin\`, then rerun \`harness review run ${pr}\`.`,
      );
    }
    return check.sound ? earlier : undefined;
  }

  private async review(
    pr: number,
    head: string,
    earlier: EarlierReview | undefined,
  ): Promise<string[]> {
    const name = `pr${pr}-reviewer`;
    await this.ports.spawn(name, reviewerBrief(pr, head, earlier, this.app));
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
