import type { Runner, RunOptions, RunResult } from "../runtime/index.js";
import { HoldingError } from "./manifest.js";

const GIT_MS = 120_000;
const SAFE = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "transfer.fsckObjects=true",
  "--literal-pathspecs",
];

export class SafeGit {
  constructor(
    private readonly runner: Runner,
    private readonly root: string,
  ) {}

  run(args: string[], options: RunOptions = {}): Promise<RunResult> {
    return this.runner.run("git", [...SAFE, ...args], {
      ...options,
      cwd: this.root,
      timeoutMs: GIT_MS,
    });
  }

  async out(args: string[], options: RunOptions = {}): Promise<string> {
    const done = await this.run(args, options);
    if (done.code !== 0) {
      throw gitFailed(args, done);
    }
    return done.stdout;
  }
}

export const gitFailed = (
  args: string[],
  { stderr }: RunResult,
): HoldingError =>
  new HoldingError(
    `\`git ${args.join(" ")}\` failed: ${stderr.trim()}. Fix the cause that git names (\`gh auth status\` shows the access to a private repository), then run it again.`,
  );
