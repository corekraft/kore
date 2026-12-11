import type { Runner, RunResult } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";

const MERGE_BASE_JQ = ".merge_base_commit.sha";

type Git = (args: readonly string[]) => Promise<RunResult>;

const FETCH_FIX = "Fetch the history of the PR's base branch.";

export function withoutGit(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

async function mergeBase(
  git: Git,
  base: string,
  head: string,
): Promise<string> {
  const done = await git(["merge-base", base, head]);
  const found = done.stdout.trim();
  if (done.code !== 0 || found === "") {
    throw new JudgeError(
      `git finds no merge base of ${base} and ${head}, so the PR cannot be read locally. ${FETCH_FIX}`,
    );
  }
  return found;
}

export function localApi(
  runner: Runner,
  root: string,
  repo: string,
  env: Readonly<Record<string, string | undefined>>,
  fallback: Api,
): Api {
  const contentsPrefix = `repos/${repo}/contents/`;
  const comparePrefix = `repos/${repo}/compare/`;
  const git = (args: readonly string[]) =>
    runner.run("git", args, { cwd: root, env: withoutGit(env) });

  const contentsAt = async (resource: string): Promise<string | undefined> => {
    const at = resource.lastIndexOf("?ref=");
    if (at < 0) {
      return undefined;
    }
    const path = resource.slice(contentsPrefix.length, at);
    const sha = resource.slice(at + "?ref=".length);
    const done = await git(["show", `${sha}:${path}`]);
    if (done.code !== 0) {
      throw new JudgeError(`HTTP 404: Not Found: ${path} at ${sha}`);
    }
    return done.stdout;
  };

  const compareOf = async (
    resource: string,
    args: readonly string[],
  ): Promise<string | undefined> => {
    const [base, head] = resource.slice(comparePrefix.length).split("...");
    if (base === undefined || head === undefined) {
      return undefined;
    }
    const found = await mergeBase(git, base, head);
    if (args.includes("--jq")) {
      return args.includes(MERGE_BASE_JQ) ? `${found}\n` : undefined;
    }
    const behind = await git(["rev-list", "--count", `${head}..${base}`]);
    const behindBy = Number(behind.stdout.trim());
    if (behind.code !== 0 || !Number.isInteger(behindBy)) {
      throw new JudgeError(
        `git could not count how far ${head} is behind ${base}, so the PR cannot be read locally: ${behind.stderr.trim()}. ${FETCH_FIX}`,
      );
    }
    return JSON.stringify({
      merge_base_commit: { sha: found },
      behind_by: behindBy,
    });
  };

  const answer = (
    resource: string,
    args: readonly string[],
  ): Promise<string | undefined> => {
    if (resource.startsWith(contentsPrefix) && !args.includes("--jq")) {
      return contentsAt(resource);
    }
    if (resource.startsWith(comparePrefix)) {
      return compareOf(resource, args);
    }
    return Promise.resolve(undefined);
  };

  return async (args) => {
    const resource = args.find((arg) => arg.startsWith("repos/"));
    const local =
      args[0] === "api" && resource !== undefined
        ? await answer(resource, args)
        : undefined;
    return local ?? fallback(args);
  };
}
