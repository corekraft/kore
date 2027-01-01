import { join } from "node:path";
import {
  CommandError,
  type Clock,
  type FileSystem,
  type Runner,
} from "../runtime/index.js";
import {
  FACTORY_POST,
  LANE_POST,
  POST_GAP_MS,
  type PostTarget,
} from "./lane-post.js";
import { HOLD_FILES, lastPostOf } from "./post-rules.js";
import type { Outcome } from "./publish.js";
import {
  answerOf,
  handPostOf,
  listingsOf,
  liveRunsOf,
  rereadOf,
  unreadRunsOf,
  verdictsOf,
  type Answer,
  type Run,
  type Unread,
} from "./watch-runs.js";

const HOLDS = HOLD_FILES;
const STALE_MS = 1_800_000;
const MAX_READS = 3;

export interface WatchInput {
  pid: number;
  lanesDir: string;
  fs: Pick<FileSystem, "exists">;
  runner: Runner;
  clock: Pick<Clock, "now" | "sleep">;
  publish: {
    factory(): Promise<Outcome>;
    lane(staleMs: number): Promise<Outcome>;
  };
  stdout(text: string): void;
  stderr(text: string): void;
}

interface Turn {
  target: PostTarget;
  post(publish: WatchInput["publish"]): Promise<Outcome>;
}

const TURNS: Turn[] = [
  { target: FACTORY_POST, post: (publish) => publish.factory() },
  { target: LANE_POST, post: (publish) => publish.lane(STALE_MS) },
];

interface Pending {
  workflow: string;
  before: number | undefined;
  reads: number;
}

interface Step {
  at: number;
  ended?: number | undefined;
  pending?: Pending;
  held?: true;
}

interface Kept {
  pending: Pending | undefined;
  read: Map<string, number>;
  missed: number;
}

async function outcomeOf(input: WatchInput, turn: Turn): Promise<Outcome> {
  try {
    return await turn.post(input.publish);
  } catch (error) {
    if (error instanceof CommandError) {
      return { ok: false, stderr: [`${error.message}\n`] };
    }
    throw error;
  }
}

function noticeOf(
  { unread, command, retry }: Unread,
  { workflow, reads }: Pick<Pending, "workflow" | "reads">,
): string {
  return reads < MAX_READS
    ? `${unread} The watch posts nothing until this answer is read, and reads it again at its next turn (failed read ${reads} of ${MAX_READS}). To read it yourself, run \`${command}\`.\n`
    : `${unread} The answer was not read in ${MAX_READS} reads, so the watch stops. Read it with \`${command}\` and fix the cause. When that run did not answer 202, or its answer stays unreadable, ${retry ?? handPostOf(workflow)}. Then start the watch again.\n`;
}

function stepOf(input: WatchInput, run: Pending, answer: Answer): Step {
  const at = input.clock.now().getTime();
  if (typeof answer !== "object") {
    return { at, ended: answer };
  }
  const reads = run.reads + 1;
  input.stderr(noticeOf(answer, { ...run, reads }));
  return reads < MAX_READS
    ? { at, pending: { ...run, reads } }
    : { at, ended: 1 };
}

async function leftStepOf(
  input: WatchInput,
  listed: Record<string, Run[]>,
  kept: Kept,
): Promise<Step | undefined> {
  for (const { target } of TURNS) {
    const { workflow } = target;
    const runs = listed[workflow] ?? [];
    const unread = unreadRunsOf(runs, kept.read.get(workflow));
    const answer = await verdictsOf(input, workflow, unread);
    const at = input.clock.now().getTime();
    if (typeof answer === "number") {
      return { at, ended: answer };
    }
    if (answer !== undefined) {
      kept.missed += 1;
      input.stderr(noticeOf(answer, { workflow, reads: kept.missed }));
      return kept.missed < MAX_READS ? { at, held: true } : { at, ended: 1 };
    }
    kept.read.set(workflow, runs[0]?.databaseId ?? 0);
  }
  kept.missed = 0;
  return undefined;
}

async function blockedStepOf(
  input: WatchInput,
  turn: Turn,
  { listed, kept }: { listed: Record<string, Run[]>; kept: Kept },
): Promise<Step | undefined> {
  const [busy] = liveRunsOf(listed);
  if (busy !== undefined) {
    input.stdout(
      `Skipped the ${turn.target.name} post: ${busy.url} is ${busy.status.replace("_", " ")}.\n`,
    );
    return { at: input.clock.now().getTime() };
  }
  return leftStepOf(input, listed, kept);
}

async function holdStepOf(
  input: WatchInput,
  at: number,
): Promise<Step | undefined> {
  const held = await heldBy(input);
  if (held === undefined) {
    return undefined;
  }
  input.stdout(`The watch stops: ${held} is in the lanes folder.\n`);
  return { at, ended: 0 };
}

function gapStepOf(
  input: WatchInput,
  turn: Turn,
  listed: Record<string, Run[]>,
  at: number,
): Step | undefined {
  const last = lastPostOf(listed[turn.target.workflow] ?? []);
  if (last === undefined || at >= last.at + POST_GAP_MS) {
    return undefined;
  }
  input.stdout(
    `Skipped the ${turn.target.name} post: the last run ${last.run.url} was at ${last.run.createdAt}. ${turn.target.subject} posts at most once in 4 minutes.\n`,
  );
  return { at: last.at };
}

function reportOutcome(input: WatchInput, outcome: Outcome): void {
  if (outcome.ok) {
    input.stdout(outcome.stdout);
    for (const line of outcome.stderr ?? []) {
      input.stderr(line);
    }
    return;
  }
  for (const line of outcome.stderr) {
    input.stderr(line);
  }
}

async function postOf(
  input: WatchInput,
  turn: Turn,
  kept: Kept,
): Promise<Step> {
  const now = input.clock.now().getTime();
  const listed = await listingsOf(
    input.runner,
    TURNS.map(({ target }) => target.workflow),
  );
  if (typeof listed === "string") {
    input.stderr(`${listed}\n`);
    return { at: now };
  }
  const blocked = await blockedStepOf(input, turn, { listed, kept });
  if (blocked !== undefined) {
    return blocked;
  }
  const held = await holdStepOf(input, now);
  if (held !== undefined) {
    return held;
  }
  const gap = gapStepOf(input, turn, listed, now);
  if (gap !== undefined) {
    return gap;
  }
  const { workflow } = turn.target;
  const before = listed[workflow]?.[0]?.databaseId;
  const outcome = await outcomeOf(input, turn);
  const at = input.clock.now().getTime();
  reportOutcome(input, outcome);
  if (!outcome.ok && outcome.maybeDispatched !== true) {
    return (await holdStepOf(input, at)) ?? { at };
  }
  const run = { workflow, before, reads: 0 };
  const step = stepOf(input, run, await answerOf(input, workflow, before));
  return step.pending === undefined ? { ...step, at } : step;
}

async function turnOf(
  input: WatchInput,
  turn: Turn,
  kept: Kept,
): Promise<Step> {
  const { pending } = kept;
  if (pending !== undefined) {
    const { workflow, before } = pending;
    const answer = await rereadOf(input, workflow, before);
    const again = stepOf(input, pending, answer);
    if (again.pending !== undefined || again.ended !== undefined) {
      return again;
    }
  }
  return postOf(input, turn, kept);
}

async function heldBy({
  fs,
  lanesDir,
}: WatchInput): Promise<string | undefined> {
  for (const name of HOLDS) {
    const path = join(lanesDir, name);
    if (await fs.exists(path)) {
      return path;
    }
  }
  return undefined;
}

export async function watchOf(input: WatchInput): Promise<number> {
  input.stdout(
    `The watch runs as process ${input.pid}. It stops when ${HOLDS.join(" or ")} is in ${input.lanesDir}.\n`,
  );
  const due = new Map<string, number>();
  const kept: Kept = { pending: undefined, read: new Map(), missed: 0 };
  for (;;) {
    for (const turn of TURNS) {
      const wait =
        (due.get(turn.target.name) ?? 0) - input.clock.now().getTime();
      if (wait > 0) {
        await input.clock.sleep(wait);
      }
      const held = await heldBy(input);
      if (held !== undefined) {
        input.stdout(`The watch stops: ${held} is in the lanes folder.\n`);
        return 0;
      }
      const step = await turnOf(input, turn, kept);
      kept.pending = step.pending;
      const holds = kept.pending !== undefined || step.held === true;
      for (const { target } of holds ? TURNS : [turn]) {
        due.set(target.name, step.at + POST_GAP_MS);
      }
      if (step.ended !== undefined) {
        return step.ended;
      }
    }
  }
}
