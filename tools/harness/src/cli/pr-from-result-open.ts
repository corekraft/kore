import { JudgeError, NONE } from "../judge/index.js";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import { pullsOf, type TicketFacts } from "./pr-from-result-git.js";
import type { ResultFacts } from "./pr-from-result-result.js";
import {
  alreadyOpen,
  bodyOf,
  openByHand,
  prOpenMissing,
  prOpenRefused,
  pullClosed,
  stopBeforeCommit,
} from "./pr-from-result-text.js";

export interface OpenPorts {
  openRun(context: CommandContext): Promise<number>;
}

const OPENED_BY_HAND: readonly string[] = ["expand-contract", NONE];

export function openablePattern(pattern: string): string {
  if (OPENED_BY_HAND.includes(pattern)) {
    throw new JudgeError(openByHand(pattern));
  }
  return pattern;
}

export async function printAlreadyOpen(
  deps: CliDeps,
  root: string,
  repo: string,
  branch: string,
): Promise<boolean> {
  const pulls = await pullsOf(deps.runner, root, repo, branch);
  const open = pulls.find((pull) => pull.state === "OPEN");
  if (open !== undefined) {
    deps.stdout(alreadyOpen(branch, open.url));
    return true;
  }
  const done = pulls[0];
  if (done !== undefined) {
    throw new JudgeError(pullClosed(branch, done.state, done.url));
  }
  return false;
}

export function printStop(
  deps: CliDeps,
  worktree: string,
  result: ResultFacts,
): void {
  deps.stdout(stopBeforeCommit(worktree, result));
}

export async function openAndWrite(
  deps: CliDeps,
  ports: OpenPorts,
  target: {
    root: string;
    repo: string;
    branch: string;
    worktree: string;
    result: ResultFacts;
    ticket: TicketFacts;
    pattern: string;
    sandboxRun: string;
  },
): Promise<void> {
  const { root, repo, branch, worktree, result, ticket, pattern, sandboxRun } =
    target;
  const opened = await ports.openRun({
    json: false,
    options: {
      title: ticket.title,
      pattern,
      issue: String(result.ticket),
      body: bodyOf(result, ticket, sandboxRun),
    },
    lists: { run: [] },
    deps: {
      ...deps,
      root: () => Promise.resolve(worktree),
      reviewRoot: () => Promise.resolve(root),
    },
  });
  if (opened !== 0) {
    throw new JudgeError(prOpenRefused(branch));
  }
  const pull = (await pullsOf(deps.runner, root, repo, branch)).find(
    (listed) => listed.state === "OPEN",
  );
  if (pull === undefined) {
    throw new JudgeError(prOpenMissing(branch));
  }
  deps.stdout(`${pull.url}\n`);
}
