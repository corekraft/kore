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
import type { Outcome } from "./publish.js";
import {
  answerOf,
  listingsOf,
  liveRunsOf,
  rereadOf,
  type Answer,
  type Unread,
} from "./watch-runs.js";

const HOLDS = ["cockpit-post.hold", "merge.hold"];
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
  id?: number | undefined;
  reads: number;
}

interface Step {
  at: number;
  ended?: number | undefined;
  pending?: Pending;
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

function noticeOf({ unread, command }: Unread, reads: number): string {
  return reads < MAX_READS
    ? `${unread} The watch posts nothing until this answer is read, and reads it again at its next turn (failed read ${reads} of ${MAX_READS}). To read it yourself, run \`${command}\`.\n`
    : `${unread} The answer was not read in ${MAX_READS} reads, so the watch stops. Read it with \`${command}\`, fix the cause, then start the watch again.\n`;
}

function stepOf(input: WatchInput, run: Pending, answer: Answer): Step {
  const at = input.clock.now().getTime();
  if (typeof answer !== "object") {
    return { at, ended: answer };
  }
  const reads = run.reads + 1;
  input.stderr(noticeOf(answer, reads));
  return reads < MAX_READS
    ? { at, pending: { ...run, id: answer.id, reads } }
    : { at, ended: 1 };
}

async function postOf(input: WatchInput, turn: Turn): Promise<Step> {
  const now = input.clock.now().getTime();
  const listed = await listingsOf(
    input.runner,
    TURNS.map(({ target }) => target.workflow),
  );
  if (typeof listed === "string") {
    input.stderr(`${listed}\n`);
    return { at: now };
  }
  const [busy] = liveRunsOf(listed);
  if (busy !== undefined) {
    input.stdout(
      `Skipped the ${turn.target.name} post: ${busy.url} is ${busy.status.replace("_", " ")}.\n`,
    );
    return { at: now };
  }
  const { workflow } = turn.target;
  const before = listed[workflow]?.[0]?.databaseId;
  const outcome = await outcomeOf(input, turn);
  const at = input.clock.now().getTime();
  if (!outcome.ok) {
    for (const line of outcome.stderr) {
      input.stderr(line);
    }
    if (outcome.maybeDispatched !== true) {
      return { at };
    }
  } else {
    input.stdout(outcome.stdout);
  }
  const run = { workflow, before, reads: 0 };
  const step = stepOf(input, run, await answerOf(input, workflow, before));
  return step.pending === undefined ? { ...step, at } : step;
}

async function turnOf(
  input: WatchInput,
  turn: Turn,
  pending: Pending | undefined,
): Promise<Step> {
  if (pending !== undefined) {
    const { workflow, before, id } = pending;
    const answer = await rereadOf(input, workflow, before, id);
    const read = stepOf(input, pending, answer);
    if (read.pending !== undefined || read.ended !== undefined) {
      return read;
    }
  }
  return postOf(input, turn);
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
  let pending: Pending | undefined;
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
      const step = await turnOf(input, turn, pending);
      pending = step.pending;
      for (const { target } of pending === undefined ? [turn] : TURNS) {
        due.set(target.name, step.at + POST_GAP_MS);
      }
      if (step.ended !== undefined) {
        return step.ended;
      }
    }
  }
}
