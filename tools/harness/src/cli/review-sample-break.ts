import {
  JudgeError,
  SAMPLE_LIMIT_PERCENT,
  type LightSampleMeasure,
  type SampleBreak,
} from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";

type Environment = Readonly<Record<string, string | undefined>>;
const SENDER_COMMAND = "review sample";

export const BREAK_TITLE = "Light path turned off after a sampled rule break";

const ISSUE_URL = /\/issues\/(\d+)$/;

function issueBody(
  breaks: readonly SampleBreak[],
  measure: LightSampleMeasure,
): string {
  const listed = breaks
    .map(
      (breaking) =>
        `- [${breaking.title}](${breaking.url}): ${breaking.findings.join("; ")}`,
    )
    .join("\n");
  return [
    `The light path's sample of the last 7 days passed its limit of more than ${SAMPLE_LIMIT_PERCENT} percent: ${measure.ruleBreaks} rule breaks in ${measure.sampled} sampled light merges.`,
    `Breaking merges:\n\n${listed}`,
    "`harness review sample` opens a pull request that sets `light-path` to false in the local overlay, so the light path stops.",
  ].join("\n\n");
}

export class BreakFiler {
  constructor(
    private readonly runner: Runner,
    private readonly root: string,
    private readonly env: Environment,
  ) {}

  private signed(body: string): string {
    const signed = signedBody(this.env, SENDER_COMMAND, body);
    if ("error" in signed) {
      throw new JudgeError(signed.error);
    }
    return signed.body;
  }

  async fileIssue(
    breaks: readonly SampleBreak[],
    measure: LightSampleMeasure,
  ): Promise<string> {
    const done = await this.runner.run(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        this.signed(issueBody(breaks, measure)),
      ],
      { cwd: this.root },
    );
    if (done.code !== 0) {
      throw new JudgeError(
        `\`gh issue\` failed: ${done.stderr.trim() || "no output"}. Fix that, then run the sample again.`,
      );
    }
    const url = done.stdout.trim();
    if (!ISSUE_URL.test(url)) {
      throw new JudgeError(
        `\`gh issue create\` printed no issue URL, so the break may or may not be recorded. Search the open issues titled \`${BREAK_TITLE}\` first, and file one by hand only if none is open. Then run the sample again.`,
      );
    }
    return url;
  }
}
