import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { hooksOff } from "./pr-from-result-kore.js";
import { patternOfBody } from "./pr-open-ticket.js";
import { said } from "./pr-from-result-text.js";

export interface OpenPull {
  number: number;
  url: string;
  state: string;
}

export interface TicketFacts {
  title: string;
  url: string;
  body: string;
}

export async function refuseBaseOffMain(
  runner: Runner,
  root: string,
  base: string,
): Promise<void> {
  const fetched = await runner.run("git", ["fetch", "origin", "main"], {
    cwd: root,
  });
  if (fetched.code !== 0) {
    throw new JudgeError(
      `git fetch origin main failed with ${said(fetched.stderr)}, so nothing was unpacked; check the network and the origin remote, then rerun.`,
    );
  }
  const ancestor = await runner.run(
    "git",
    ["merge-base", "--is-ancestor", base, "origin/main"],
    { cwd: root },
  );
  if (ancestor.code !== 0) {
    throw new JudgeError(
      `The base ${base} is not a commit of origin/main, so nothing was unpacked; set base in the result to a commit of origin/main, then rerun.`,
    );
  }
}

export async function pullsOf(
  runner: Runner,
  root: string,
  repo: string,
  branch: string,
): Promise<OpenPull[]> {
  const listed = await runner.run(
    "gh",
    [
      "pr",
      "list",
      "--repo",
      repo,
      "--head",
      branch,
      "--state",
      "all",
      "--json",
      "number,url,state",
    ],
    { cwd: root },
  );
  if (listed.code !== 0) {
    throw new JudgeError(
      `gh pr list failed for ${branch} in ${repo} with ${said(listed.stderr)}, so no pull request was read; check gh auth status, then rerun.`,
    );
  }
  const pulls = jsonOf(listed.stdout, `gh pr list for ${branch} in ${repo}`);
  if (!Array.isArray(pulls)) {
    throw new JudgeError(
      `gh pr list for ${branch} in ${repo} printed JSON that is not a list, so no pull request was read; check gh auth status, then rerun.`,
    );
  }
  return pulls as OpenPull[];
}

export async function ticketOf(
  runner: Runner,
  root: string,
  repo: string,
  ticket: number,
): Promise<TicketFacts> {
  const done = await runner.run(
    "gh",
    [
      "issue",
      "view",
      String(ticket),
      "--repo",
      repo,
      "--json",
      "title,url,body",
    ],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh issue view failed for the ticket in ${repo} with ${said(done.stderr)}, so nothing was opened; check gh auth status, then rerun.`,
    );
  }
  const value = jsonOf(
    done.stdout,
    `gh issue view of the ticket in ${repo}`,
  ) as { title?: unknown; url?: unknown; body?: unknown } | undefined;
  if (
    typeof value?.title !== "string" ||
    typeof value.url !== "string" ||
    typeof value.body !== "string"
  ) {
    throw new JudgeError(
      `gh issue view printed no title, url or body for the ticket in ${repo}, so nothing was opened; check the ticket on GitHub, then rerun.`,
    );
  }
  return { title: value.title, url: value.url, body: value.body };
}

export function patternOf(body: string): string {
  let pattern: string | undefined;
  try {
    pattern = patternOfBody(
      body,
      "rerun `harness pr from-result` with the same arguments",
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new JudgeError(
      `The Safety pattern of the ticket cannot be read, so nothing was opened; the reader says ${said(reason)}.`,
    );
  }
  if (pattern === undefined) {
    throw new JudgeError(
      "The ticket has no Safety pattern line, so nothing was opened; add the line to the ticket on GitHub, then rerun.",
    );
  }
  return pattern;
}

export async function branchAndPush(
  runner: Runner,
  root: string,
  worktree: string,
  branch: string,
  commit: string,
): Promise<void> {
  const existing = await runner.run(
    "git",
    ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`],
    { cwd: root },
  );
  if (existing.code === 0 && existing.stdout.trim() !== commit) {
    throw new JudgeError(
      `The branch ${branch} already exists on another commit, so nothing was pushed; check that branch with git log, delete it when it is stale, then rerun.`,
    );
  }
  const switched = await runner.run(
    "git",
    existing.code === 0 ? ["switch", branch] : ["switch", "-c", branch],
    { cwd: worktree, env: hooksOff() },
  );
  if (switched.code !== 0) {
    throw new JudgeError(
      `git switch to ${branch} failed with ${said(switched.stderr)}, so nothing was pushed; fix the reason, then rerun.`,
    );
  }
  const pushed = await runner.run("git", ["push", "-u", "origin", branch], {
    cwd: worktree,
    env: hooksOff(),
  });
  if (pushed.code !== 0) {
    throw new JudgeError(
      `git push of ${branch} failed with ${said(pushed.stderr)}, so no pull request was opened; fix the reason, then rerun with the same arguments.`,
    );
  }
}

export function jsonOf(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new JudgeError(
      `${what} printed output that is not JSON, so nothing was opened; check gh with gh auth status, then rerun.`,
    );
  }
}
