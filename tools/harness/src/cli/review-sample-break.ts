import { join } from "node:path";
import {
  JudgeError,
  LIGHT_PATH_FLAG,
  SAMPLE_LIMIT_PERCENT,
  type LightSampleMeasure,
  type SampleBreak,
} from "../judge/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";

type Environment = Readonly<Record<string, string | undefined>>;
const SENDER_COMMAND = "review sample";

export const BREAK_TITLE = "Light path turned off after a sampled rule break";
const FLAG_OFF_TITLE =
  "chore(harness): turn light-path off after a sampled rule break";
export const FLAG_OFF_QUERY = "turn light-path off after a sampled rule break";
export const OVERLAY = "infra/environments/local/environment.yaml";
const FLAG_OFF_SAFETY = "feature-flagged";

const ISSUE_URL = /\/issues\/(\d+)$/;
const PULL_URL = /\/pull\/\d+$/;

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

function withFlagOff(text: string): string | undefined {
  const entry = new RegExp(`(["']?)${LIGHT_PATH_FLAG}\\1(\\s*:\\s*)true\\b`);
  return entry.test(text)
    ? text.replace(entry, `$1${LIGHT_PATH_FLAG}$1$2false`)
    : undefined;
}

export class BreakFiler {
  constructor(
    private readonly runner: Runner,
    private readonly fs: FileSystem,
    private readonly root: string,
    private readonly scratch: string,
    private readonly env: Environment,
  ) {}

  private signed(body: string): string {
    const signed = signedBody(this.env, SENDER_COMMAND, body);
    if ("error" in signed) {
      throw new JudgeError(signed.error);
    }
    return signed.body;
  }

  private async run(
    command: string,
    args: string[],
    cwd: string,
  ): Promise<string> {
    const done = await this.runner.run(command, args, { cwd });
    if (done.code !== 0) {
      throw new JudgeError(
        `\`${command} ${args[0]}\` failed: ${done.stderr.trim() || "no output"}. Fix that, then run the sample again.`,
      );
    }
    return done.stdout.trim();
  }

  async fileIssue(
    breaks: readonly SampleBreak[],
    measure: LightSampleMeasure,
  ): Promise<string> {
    const url = await this.run(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        this.signed(issueBody(breaks, measure)),
      ],
      this.root,
    );
    if (!ISSUE_URL.test(url)) {
      throw new JudgeError(
        `\`gh issue create\` printed no issue URL, so the break may or may not be recorded. Search the open issues titled \`${BREAK_TITLE}\` first, and file one by hand only if none is open. Then run the sample again.`,
      );
    }
    return url;
  }

  async turnOff(issueUrl: string): Promise<string> {
    const issue = ISSUE_URL.exec(issueUrl)?.[1];
    if (issue === undefined) {
      throw new JudgeError(
        `The break issue ${issueUrl} has no issue number in its URL, so the flag-off pull request cannot refer to it. Check the issue on GitHub, then run the sample again.`,
      );
    }
    const branch = `light-sample/light-path-off-${issue}`;
    const dir = join(this.scratch, `light-path-off-${issue}`);
    await this.run("git", ["fetch", "--prune", "origin"], this.root);
    await this.runner.run("git", ["worktree", "remove", "--force", dir], {
      cwd: this.root,
    });
    await this.runner.run("git", ["worktree", "prune"], { cwd: this.root });
    await this.run(
      "git",
      ["worktree", "add", "-B", branch, dir, "origin/main"],
      this.root,
    );
    try {
      return await this.open(issueUrl, issue, branch, dir);
    } finally {
      await this.runner.run("git", ["worktree", "remove", "--force", dir], {
        cwd: this.root,
      });
      await this.runner.run("git", ["branch", "-D", branch], {
        cwd: this.root,
      });
    }
  }

  private async open(
    issueUrl: string,
    issue: string,
    branch: string,
    dir: string,
  ): Promise<string> {
    const path = join(dir, OVERLAY);
    const off = withFlagOff(await this.fs.readFile(path));
    if (off === undefined) {
      throw new JudgeError(
        `${OVERLAY} on origin/main does not set ${LIGHT_PATH_FLAG} to true, so the light path is already off there and a pull request would change nothing. Run git pull in this checkout, then run the sample again.`,
      );
    }
    const body = this.signed(
      [
        `Turns \`${LIGHT_PATH_FLAG}\` off in the local overlay. The light-path sample passed its limit, and [${BREAK_TITLE}](${issueUrl}) names the rule breaks.`,
        "Prepared by `harness review sample`. It is not merged here: the judge approves and merges it like any change.",
        `Refs #${issue}`,
        `Safety pattern: ${FLAG_OFF_SAFETY}`,
      ].join("\n\n"),
    );
    await this.fs.writeFile(path, off);
    await this.run("git", ["add", OVERLAY], dir);
    await this.run(
      "git",
      [
        "commit",
        "-m",
        FLAG_OFF_TITLE,
        "-m",
        `Turns ${LIGHT_PATH_FLAG} off in the local overlay. Issue: [${BREAK_TITLE}](${issueUrl})`,
      ],
      dir,
    );
    await this.run(
      "git",
      ["push", "--force-with-lease", "origin", branch],
      dir,
    );
    const url = await this.run(
      "gh",
      [
        "pr",
        "create",
        "--base",
        "main",
        "--head",
        branch,
        "--title",
        FLAG_OFF_TITLE,
        "--body",
        body,
      ],
      dir,
    );
    if (!PULL_URL.test(url)) {
      throw new JudgeError(
        `\`gh pr create\` printed no pull request URL. The branch ${branch} is pushed; open its pull request by hand with \`Safety pattern: ${FLAG_OFF_SAFETY}\`, then run the sample again.`,
      );
    }
    return url;
  }
}
