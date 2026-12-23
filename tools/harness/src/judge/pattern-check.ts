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

export interface ComparedRefs {
  base?: string;
  head?: string;
}

export interface PatternCheckInput extends ComparedRefs {
  runner: Runner;
  env: Readonly<Record<string, string | undefined>>;
  root: string;
  repo: string;
  pattern: string;
  upstreamGate: UpstreamMode;
}

export type PatternCheck =
  | { status: "passes" }
  | { status: "fails"; reason: string }
  | { status: "unchecked" };

const fetchFix = (ref: string) =>
  `Fetch ${ref}, then rerun \`harness pr open\`.`;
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

async function refNames(
  runner: Runner,
  root: string,
  gitEnv: Readonly<Record<string, string>>,
  { base = "main", head }: ComparedRefs,
): Promise<{ baseRef: string; headRef: string }> {
  const baseRef = `origin/${base}`;
  if (head === undefined) {
    return { baseRef, headRef: "HEAD" };
  }
  const current = await runner.run(
    "git",
    ["rev-parse", "--abbrev-ref", "HEAD"],
    {
      cwd: root,
      env: gitEnv,
    },
  );
  return {
    baseRef,
    headRef: head === current.stdout.trim() ? "HEAD" : `origin/${head}`,
  };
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
  const { runner, env, root, repo, pattern, upstreamGate } = input;
  if (!isLocal(pattern)) {
    return { status: "unchecked" };
  }
  const gitEnv = withoutGit(env);
  const { baseRef, headRef } = await refNames(runner, root, gitEnv, input);
  const baseSha = await commitOf(
    runner,
    root,
    gitEnv,
    baseRef,
    fetchFix(baseRef),
  );
  const headSha = await commitOf(
    runner,
    root,
    gitEnv,
    headRef,
    headRef === "HEAD" ? HEAD_FIX : fetchFix(headRef),
  );
  const diff = await runner.run(
    "git",
    ["diff", "--no-color", "--no-ext-diff", "-M", `${baseRef}...${headRef}`],
    { cwd: root, env: gitEnv },
  );
  if (diff.code !== 0) {
    throw new JudgeError(
      `git could not write the diff from ${baseRef} to ${headRef}: ${diff.stderr.trim()}. ${fetchFix(baseRef)}`,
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
    await hintsOf(pattern, api, repo, { baseSha, body: "", headSha }, files),
    upstreamGate,
    pattern,
  );
  const verdict = assess(pattern, hints, files);
  return verdict.patternMismatch === undefined
    ? { status: "passes" }
    : { status: "fails", reason: verdict.patternMismatch };
}
