import type { Runner } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { fetchFromGitHub } from "./pr-diff.js";

export interface VerdictHeadsInput {
  root: string;
  repo: string;
  base: string;
  head: string;
  earlierHeads: readonly string[];
  carryOn: boolean;
  fetchFirst?: boolean;
  warn?: (line: string) => void;
}

const BASE_BRANCH = "main";
export const VERDICT_CARRY_FLAG = "verdict-carry";
const SHA = /^[0-9a-f]{40}$/;
const RAW_DIFF = ["diff", "--raw", "--no-renames", "--full-index"];

async function git(
  runner: Runner,
  root: string,
  args: readonly string[],
): Promise<string | undefined> {
  const answer = await runner.run("git", ["--no-replace-objects", ...args], {
    cwd: root,
  });
  return answer.code === 0 ? answer.stdout : undefined;
}

function linesOf(text: string | undefined): string[] {
  return (text ?? "").split("\n").filter((line) => line !== "");
}

async function mainSha(
  runner: Runner,
  repo: string,
): Promise<string | undefined> {
  const answer = await runner.run("gh", [
    "api",
    `repos/${repo}/commits/${BASE_BRANCH}`,
    "--jq",
    ".sha",
  ]);
  const sha = answer.stdout.trim();
  return answer.code === 0 && SHA.test(sha) ? sha : undefined;
}

async function ancestor(
  runner: Runner,
  root: string,
  older: string,
  newer: string,
): Promise<boolean> {
  const answer = await git(runner, root, [
    "merge-base",
    "--is-ancestor",
    older,
    newer,
  ]);
  return answer !== undefined;
}

async function soleMergeBase(
  runner: Runner,
  root: string,
  main: string,
  head: string,
): Promise<string | undefined> {
  const found = linesOf(
    await git(runner, root, ["merge-base", "--all", main, head]),
  );
  const only = found.length === 1 ? found[0] : undefined;
  return only !== undefined && SHA.test(only) ? only : undefined;
}

async function mergesOnlyMain(
  runner: Runner,
  root: string,
  main: string,
  earlier: string,
  head: string,
): Promise<boolean> {
  const commits = linesOf(
    await git(runner, root, [
      "rev-list",
      "--first-parent",
      "--parents",
      `${earlier}..${head}`,
    ]),
  ).map((line) => line.split(" "));
  if (commits.at(-1)?.[1] !== earlier) {
    return false;
  }
  for (const tokens of commits) {
    const [commit = "", first = "", second = ""] = tokens;
    if (
      tokens.length !== 3 ||
      ![commit, first, second].every((value) => SHA.test(value))
    ) {
      return false;
    }
    if (!(await ancestor(runner, root, second, main))) {
      return false;
    }
    const merged = linesOf(
      await git(runner, root, ["merge-tree", "--write-tree", first, second]),
    )[0];
    const tree = await git(runner, root, ["rev-parse", `${commit}^{tree}`]);
    if (merged === undefined || tree === undefined || merged !== tree.trim()) {
      return false;
    }
  }
  return true;
}

async function carries(
  runner: Runner,
  root: string,
  main: string,
  earlier: string,
  head: string,
): Promise<boolean> {
  if (!(await ancestor(runner, root, earlier, head))) {
    return false;
  }
  const earlierBase = await soleMergeBase(runner, root, main, earlier);
  const headBase = await soleMergeBase(runner, root, main, head);
  if (earlierBase === undefined || headBase === undefined) {
    return false;
  }
  const before = await git(runner, root, [...RAW_DIFF, earlierBase, earlier]);
  const after = await git(runner, root, [...RAW_DIFF, headBase, head]);
  if (before === undefined || before !== after) {
    return false;
  }
  return await mergesOnlyMain(runner, root, main, earlier, head);
}

async function fetchedMainAndHead(
  runner: Runner,
  input: VerdictHeadsInput,
): Promise<boolean> {
  const fetched = await fetchFromGitHub(runner, input.root, input.repo, [
    BASE_BRANCH,
    input.head,
  ]);
  if (fetched.code === 0) {
    return true;
  }
  input.warn?.(
    `git could not fetch ${BASE_BRANCH} and head ${input.head.slice(0, 7)} from github.com/${input.repo} to carry the judge's verdicts: ${fetched.stderr.trim()}. Fix access to github.com/${input.repo}, then rerun the command, which carries nothing until then.`,
  );
  return false;
}

export async function verdictHeads(
  runner: Runner,
  input: VerdictHeadsInput,
): Promise<string[]> {
  if (!input.carryOn || input.base !== BASE_BRANCH) {
    return [input.head];
  }
  if (input.fetchFirst === true && !(await fetchedMainAndHead(runner, input))) {
    return [input.head];
  }
  const main = await mainSha(runner, input.repo);
  if (main === undefined) {
    return [input.head];
  }
  const carried: string[] = [];
  for (const earlier of input.earlierHeads) {
    if (await carries(runner, input.root, main, earlier, input.head)) {
      carried.push(earlier);
    }
  }
  return [input.head, ...carried];
}

export type MainMergeCheck = (
  earlier: string,
  head: string,
) => Promise<boolean>;

async function fullCommit(
  runner: Runner,
  root: string,
  name: string,
): Promise<string | undefined> {
  const found = (
    await git(runner, root, [
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${name}^{commit}`,
    ])
  )?.trim();
  return found !== undefined && SHA.test(found) ? found : undefined;
}

export async function mainMergeCheck(
  runner: Runner,
  root: string,
  repo: string,
): Promise<MainMergeCheck> {
  const main = await mainSha(runner, repo);
  if (main === undefined) {
    throw new JudgeError(
      `Could not read the commit of ${BASE_BRANCH} for ${repo} from GitHub. Run \`gh auth status\`, then run the flow report again.`,
    );
  }
  if ((await fullCommit(runner, root, main)) === undefined) {
    throw new JudgeError(
      `This checkout does not hold commit ${main} of ${BASE_BRANCH}. Run \`git fetch origin ${BASE_BRANCH}\`, then run the flow report again.`,
    );
  }
  return async (earlier, head) => {
    const from = await fullCommit(runner, root, earlier);
    const to = await fullCommit(runner, root, head);
    return (
      from !== undefined &&
      to !== undefined &&
      (await carries(runner, root, main, from, to))
    );
  };
}
