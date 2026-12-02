import type { CliDeps } from "../runtime/index.js";
import { terminalsFor } from "../session/index.js";
import type { Terminal, Terminals } from "../terminal/index.js";
import {
  childrenPause,
  messageOf,
  pollPause,
  type Pause,
} from "./wait-pause.js";

export { pollPause, type Pause } from "./wait-pause.js";

export interface HcChildren {
  terminals: Terminals;
  self: string;
}

interface Place {
  root: string;
  repo: string;
}

const ENDED: readonly string[] = ["not-found", "not-live"];

export async function hcChildrenFor(
  deps: CliDeps,
  targets: { prs: readonly number[]; ideas: number },
): Promise<HcChildren | undefined> {
  if (targets.prs.length === 0 || targets.ideas > 0) {
    return undefined;
  }
  const terminals = terminalsFor(deps);
  const self = terminals.self();
  return self === undefined ? undefined : { terminals, self };
}

export async function startPrWatchers(
  terminals: Terminals,
  self: string,
  place: Place,
  prs: readonly number[],
  stderr: (text: string) => void,
): Promise<string[]> {
  const listed = await terminals.list({ childrenOf: self });
  if ("error" in listed) {
    throw new Error(
      `could not list the caller's watches on hc: ${messageOf(listed)}`,
    );
  }
  const named = new Map<string, Terminal>();
  for (const terminal of listed) {
    if (terminal.name !== undefined) {
      named.set(terminal.name, terminal);
    }
  }
  const starting: number[] = [];
  for (const pr of prs) {
    const holder = named.get(`pr-watch-${pr}`);
    if (holder === undefined) {
      starting.push(pr);
    } else if (holder.state !== "live") {
      throw new Error(
        `PR #${pr} has a watch that already ended, pr-watch-${pr} (terminal ${holder.id}): remove it with hc rm ${holder.id}, then wait again`,
      );
    }
  }
  const ids: string[] = [];
  for (const pr of starting) {
    const started = await terminals.run({
      argv: [
        "gh",
        "pr",
        "checks",
        String(pr),
        "--watch",
        "--fail-fast",
        "-R",
        place.repo,
      ],
      name: `pr-watch-${pr}`,
      cwd: place.root,
      parent: self,
      notify: false,
      rm: true,
    });
    if ("error" in started) {
      await stopWatchers(terminals, ids, stderr);
      throw new Error(`could not watch PR #${pr} on hc: ${messageOf(started)}`);
    }
    ids.push(started.id);
  }
  return ids;
}

export async function stopWatchers(
  terminals: Terminals,
  ids: readonly string[],
  stderr: (text: string) => void,
): Promise<void> {
  for (const id of ids) {
    const killed = await terminals.kill(id);
    if ("error" in killed && !ENDED.includes(killed.error.kind)) {
      stderr(`could not stop the watch ${id}: ${killed.error.message}\n`);
    }
  }
}

export async function withPause(
  deps: CliDeps,
  targets: { prs: readonly number[]; ideas: number },
  place: Place,
  run: (pause: Pause) => Promise<number>,
): Promise<number> {
  const children = await hcChildrenFor(deps, targets);
  if (children === undefined) {
    return await run(pollPause(deps.clock));
  }
  return await watchOnChildren(children, deps, place, targets.prs, run);
}

export async function watchOnChildren(
  children: HcChildren,
  deps: Pick<CliDeps, "clock" | "stderr">,
  place: Place,
  prs: readonly number[],
  run: (pause: Pause) => Promise<number>,
): Promise<number> {
  const { terminals, self } = children;
  const ids = await startPrWatchers(terminals, self, place, prs, deps.stderr);
  try {
    return await run(childrenPause({ terminals, self, clock: deps.clock }));
  } finally {
    await stopWatchers(terminals, ids, deps.stderr);
  }
}
