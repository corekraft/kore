import { join } from "node:path";
import { CommandError, type Runner } from "../runtime/index.js";

export interface StartTurnInput {
  readonly slice: string;
  readonly model: string;
  readonly packet: string;
  readonly program: readonly [string, ...string[]];
  readonly repoRoot: string;
}

export interface TurnStarted {
  readonly terminal: string;
  readonly name: string;
  readonly folder: string;
  readonly branch: string;
}

export type StartTurnResult = TurnStarted | { readonly error: string };

type Placed = Omit<TurnStarted, "terminal">;

const ISSUE_NUMBER = /^[1-9][0-9]{0,9}$/;

function commandReason(error: unknown): string {
  if (error instanceof CommandError) {
    return error.message;
  }
  throw error;
}

function parseObject(text: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

async function liveTerminals(
  runner: Runner,
  slice: string,
): Promise<string[] | { readonly error: string }> {
  const label = `kore-slice=${slice}`;
  let stdout: string;
  try {
    ({ stdout } = await runner.run("hc", ["ls", "--json", "--label", label]));
  } catch (error) {
    return {
      error: `hc ls could not list the terminals of slice ${slice}: ${commandReason(error)}. No worktree was made. Check that hc ls works, then start the slice again.`,
    };
  }
  const listed = parseObject(stdout)?.terminals;
  if (!Array.isArray(listed)) {
    return {
      error: `hc ls printed no terminal list for slice ${slice}. Run hc ls --json --label ${label} to see its output. No worktree was made.`,
    };
  }
  return listed
    .filter((terminal: { state?: unknown }) => terminal.state === "live")
    .map((terminal: { address?: unknown }) => String(terminal.address));
}

async function makeWorktree(
  runner: Runner,
  repoRoot: string,
  slice: string,
): Promise<Placed | { readonly error: string }> {
  const name = `wayfinder-${slice}`;
  const folder = join(repoRoot, ".claude", "worktrees", name);
  const branch = `wayfinder/slice-${slice}`;
  try {
    await runner.run(
      "git",
      ["worktree", "add", "-b", branch, folder, "origin/main"],
      { cwd: repoRoot },
    );
  } catch (error) {
    return {
      error: `git could not make the worktree ${folder} on branch ${branch}: ${commandReason(error)}. No terminal started. Check git worktree list. Remove a stale worktree with git worktree remove ${folder}, and a stale branch with git branch -d ${branch}, which refuses unmerged work. Then start the slice again.`,
    };
  }
  return { name, folder, branch };
}

async function launchTurn(
  runner: Runner,
  input: StartTurnInput,
  placed: Placed,
): Promise<StartTurnResult> {
  const { slice, model, packet, program } = input;
  const { name, folder, branch } = placed;
  const args = [
    "run",
    "--json",
    "--bg",
    "--name",
    name,
    "--cwd",
    folder,
    "--label",
    `kore-slice=${slice}`,
    "--label",
    `model=${model}`,
    "--",
    ...program,
    "--model",
    model,
    packet,
  ];
  let stdout: string;
  try {
    ({ stdout } = await runner.run("hc", args));
  } catch (error) {
    return {
      error: `hc did not start ${name}: ${commandReason(error)}. The worktree ${folder} and branch ${branch} are kept. Check hc ls --label kore-slice=${slice} for a live terminal first, since a timed-out hc run may have started one. Then remove the worktree with git worktree remove ${folder}, and the branch with git branch -d ${branch}, which refuses unmerged work, before starting the slice again.`,
    };
  }
  const address = parseObject(stdout)?.address;
  if (typeof address !== "string") {
    return {
      error: `hc started ${name} but printed no terminal address. Run hc ls --label kore-slice=${slice} to see whether it is live, and stop it before a second start. The worktree ${folder} and branch ${branch} are kept. Before a new start, remove them with git worktree remove ${folder} and git branch -d ${branch}.`,
    };
  }
  return { terminal: address, ...placed };
}

export async function startTurn(
  input: StartTurnInput,
  runner: Runner,
): Promise<StartTurnResult> {
  const { slice, repoRoot } = input;
  if (!ISSUE_NUMBER.test(slice)) {
    return {
      error: `No slice named ${JSON.stringify(slice)}. Pass the issue number of the slice, digits only, such as 10045.`,
    };
  }
  const live = await liveTerminals(runner, slice);
  if (!Array.isArray(live)) {
    return live;
  }
  if (live.length > 0) {
    return {
      error: `Slice ${slice} already has a live terminal ${live.join(", ")}. Run hc ls --label kore-slice=${slice} to see it. Stop it with hc kill ${live[0]}, or wait for it to finish. A start after that needs the slice's worktree and branch removed by hand first.`,
    };
  }
  const placed = await makeWorktree(runner, repoRoot, slice);
  if ("error" in placed) {
    return placed;
  }
  return launchTurn(runner, input, placed);
}
