import type { Runner } from "../runtime/index.js";
import { parseDiff } from "./diff.js";
import { JudgeError } from "./errors.js";
import { localApi, withoutGit } from "./local-api.js";
import { hintsOf, withManifestSides, withMode } from "./precheck-pattern.js";
import type { UpstreamMode } from "./upstream-gate.js";
import { assess } from "./verdict.js";

const LOCAL_PATTERNS = [
  "feature-flagged",
  "dark-launched",
  "branch-by-abstraction",
] as const;

type LocalPattern = (typeof LOCAL_PATTERNS)[number];

const isLocal = (pattern: string): pattern is LocalPattern =>
  (LOCAL_PATTERNS as readonly string[]).includes(pattern);

export interface PatternCheckInput {
  runner: Runner;
  env: Readonly<Record<string, string | undefined>>;
  root: string;
  repo: string;
  pattern: string;
  upstreamGate: UpstreamMode;
  appFlagRefusals: "audit" | "enforce";
}

export type PatternCheck =
  | { status: "passes" }
  | { status: "fails"; reason: string }
  | { status: "unchecked" };

const BASE_FIX = "Fetch origin/main, then rerun `harness pr open`.";
const HEAD_FIX =
  "Run it in a checkout that has a commit, then rerun `harness pr open`.";

async function commitOf(
  runner: Runner,
  root: string,
  gitEnv: Readonly<Record<string, string>>,
  name: string,
  fix: string,
): Promise<string> {
  const done = await runner.run("git", ["rev-parse", name], {
    cwd: root,
    env: gitEnv,
  });
  const sha = done.stdout.trim();
  if (done.code !== 0 || sha === "") {
    throw new JudgeError(
      `git could not resolve ${name}, so the pattern check cannot read the diff: ${done.stderr.trim()}. ${fix}`,
    );
  }
  return sha;
}

async function ghApi(
  runner: Runner,
  root: string,
  args: readonly string[],
): Promise<string> {
  const done = await runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new JudgeError(
      `gh ${args.slice(0, 2).join(" ")} failed: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun \`harness pr open\`.`,
    );
  }
  return done.stdout;
}

export async function patternCheckOf(
  input: PatternCheckInput,
): Promise<PatternCheck> {
  const { runner, env, root, repo, pattern, upstreamGate, appFlagRefusals } =
    input;
  if (!isLocal(pattern)) {
    return { status: "unchecked" };
  }
  const gitEnv = withoutGit(env);
  const baseSha = await commitOf(runner, root, gitEnv, "origin/main", BASE_FIX);
  const headSha = await commitOf(runner, root, gitEnv, "HEAD", HEAD_FIX);
  const diff = await runner.run(
    "git",
    ["diff", "--no-color", "--no-ext-diff", "-M", "origin/main...HEAD"],
    { cwd: root, env: gitEnv },
  );
  if (diff.code !== 0) {
    throw new JudgeError(
      `git could not write the diff from origin/main to HEAD: ${diff.stderr.trim()}. ${BASE_FIX}`,
    );
  }
  const api = localApi(runner, root, repo, env, (args) =>
    ghApi(runner, root, args),
  );
  const files = await withManifestSides(
    parseDiff(diff.stdout),
    api,
    repo,
    baseSha,
    headSha,
  );
  const hints = withMode(
    await hintsOf(
      pattern,
      api,
      repo,
      { baseSha, body: "", headSha, appFlagMode: appFlagRefusals },
      files,
    ),
    upstreamGate,
    pattern,
  );
  const verdict = assess(pattern, hints, files);
  return verdict.patternMismatch === undefined
    ? { status: "passes" }
    : { status: "fails", reason: verdict.patternMismatch };
}
