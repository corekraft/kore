import type { Runner } from "../runtime/index.js";
import { HostUpdateReadError } from "./read-error.js";

export interface ReadOptions {
  main: string;
  since?: string;
}

export interface ListedCommit {
  sha: string;
  parents: string[];
}

export interface Changes {
  paths: string[];
  links: string[];
}

const LINK_MODES: readonly string[] = ["120000", "160000"];
const REF_FIX = "Fetch origin, check the --since and --main refs, then rerun.";

const lines = (output: string): string[] =>
  output.split("\n").filter((line) => line !== "");

async function git(
  runner: Runner,
  root: string,
  args: readonly string[],
  failure: string,
): Promise<string> {
  const done = await runner.run("git", args, { cwd: root });
  if (done.code !== 0) {
    throw new HostUpdateReadError(
      `${failure}: ${done.stderr.trim() || "no output"}. ${REF_FIX}`,
    );
  }
  return done.stdout;
}

async function refuseShallow(runner: Runner, root: string): Promise<void> {
  const answer = await git(
    runner,
    root,
    ["rev-parse", "--is-shallow-repository"],
    "could not tell whether the clone is complete",
  );
  if (answer.trim() !== "false") {
    throw new HostUpdateReadError(
      "the clone is shallow, so it hides commits of main. Run `git fetch --unshallow origin`, then rerun.",
    );
  }
}

async function resolveCommit(
  runner: Runner,
  root: string,
  ref: string,
): Promise<string> {
  const output = await git(
    runner,
    root,
    ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`],
    `could not read commit ${ref}`,
  );
  return output.trim();
}

async function walk(
  runner: Runner,
  root: string,
  options: ReadOptions,
): Promise<ListedCommit[]> {
  const head = await resolveCommit(runner, root, options.main);
  const applied =
    options.since === undefined
      ? undefined
      : await resolveCommit(runner, root, options.since);
  const since = options.since === undefined ? "" : ` since ${options.since}`;
  const output = await git(
    runner,
    root,
    [
      "rev-list",
      "--first-parent",
      "--reverse",
      "--parents",
      applied === undefined ? head : `${applied}..${head}`,
    ],
    `could not read the commits of ${options.main}${since}`,
  );
  const commits: ListedCommit[] = [];
  let previous = applied;
  let broken = false;
  for (const line of lines(output)) {
    const [sha = "", ...parents] = line.split(" ");
    broken ||= parents[0] !== previous;
    previous = sha;
    commits.push({ sha, parents });
  }
  if (broken || previous !== head) {
    throw new HostUpdateReadError(
      `the first-parent history of main does not run unbroken from ${options.since ?? "its root"} to ${options.main}, so some change may go unjudged. ${REF_FIX}`,
    );
  }
  return commits;
}

export async function listCommits(
  runner: Runner,
  root: string,
  options: ReadOptions,
): Promise<ListedCommit[]> {
  await refuseShallow(runner, root);
  return await walk(runner, root, options);
}

export async function readChanges(
  runner: Runner,
  root: string,
  { sha, parents }: ListedCommit,
): Promise<Changes> {
  const [parent] = parents;
  const output = await git(
    runner,
    root,
    [
      "diff-tree",
      "-r",
      "-z",
      "--no-commit-id",
      "--ignore-submodules=none",
      parent ?? "--root",
      sha,
    ],
    `could not read the changed paths of commit ${sha}`,
  );
  const unreadable = new HostUpdateReadError(
    `git returned an unreadable list of changed paths for commit ${sha}; rerun the command.`,
  );
  const fields = output.split("\0");
  if (fields.pop() !== "" || fields.length % 2 !== 0) {
    throw unreadable;
  }
  const changes: Changes = { paths: [], links: [] };
  for (let at = 0; at < fields.length; at += 2) {
    const modes = /^:(\d{6}) (\d{6}) /.exec(fields[at] ?? "")?.slice(1);
    const path = fields[at + 1] ?? "";
    if (modes === undefined) {
      throw unreadable;
    }
    changes.paths.push(path);
    if (modes.some((mode) => LINK_MODES.includes(mode))) {
      changes.links.push(path);
    }
  }
  return changes;
}
