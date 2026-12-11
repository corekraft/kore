import {
  ACTIVATION,
  changeWriters,
  JudgeError,
  readChangeCommits,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { prOf } from "./pr-open-next.js";

const JUDGE_PATH = "tools/harness/src/judge/";

interface Target {
  pr: number;
  repo: string;
  root: string;
}

function loopChange(pattern: string, paths: readonly string[]): boolean {
  return (
    pattern === ACTIVATION || paths.some((path) => path.startsWith(JUDGE_PATH))
  );
}

function pathsOf(stdout: string, pr: number): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new JudgeError(
      `gh pr view printed unreadable output for the pull request. Check \`gh auth status\`, then run \`harness pr check ${pr}\`.`,
    );
  }
  const files =
    typeof parsed === "object" && parsed !== null
      ? Reflect.get(parsed, "files")
      : undefined;
  return Array.isArray(files)
    ? files.flatMap((file: unknown) => {
        const path =
          typeof file === "object" && file !== null
            ? Reflect.get(file, "path")
            : undefined;
        return typeof path === "string" ? [path] : [];
      })
    : [];
}

async function changedPaths(
  context: CommandContext,
  { pr, repo, root }: Target,
): Promise<string[]> {
  const done = await context.deps.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "files"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed: ${done.stderr.trim()}. Check \`gh auth status\`, then run \`harness pr check ${pr}\`.`,
    );
  }
  return pathsOf(done.stdout, pr);
}

function patternOf(context: CommandContext): string {
  const pattern = context.options["pattern"];
  return typeof pattern === "string" ? pattern : "";
}

export async function trailerWarnings(
  context: CommandContext,
  url: string,
): Promise<string[]> {
  const opened = prOf(url);
  if (opened === undefined) {
    return [];
  }
  const { pr, repo } = opened;
  try {
    const root = await context.deps.root();
    const paths = await changedPaths(context, { pr, repo, root });
    if (!loopChange(patternOf(context), paths)) {
      return [];
    }
    const commits = await readChangeCommits(context.deps.runner, {
      root,
      repo,
      pr,
    });
    const writers = changeWriters([], commits);
    return "unknown" in writers
      ? [
          `this loop change cannot be checked for its writers: ${writers.unknown}`,
        ]
      : [];
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return [
      `the commits of this loop change were not checked: ${error.message}`,
    ];
  }
}
