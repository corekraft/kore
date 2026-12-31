import { join } from "node:path";
import {
  hostLocksDirectory,
  type CliDeps,
  type Clock,
  type FileSystem,
} from "../runtime/index.js";
import { CALL_LIMIT_MS, TIMED_OUT } from "./call-limit.js";
import { withNotices } from "./held-titles.js";
import { checkedLaneRecordOf, type LaneReadInput } from "./lane-publish.js";
import {
  LANE_POST,
  POST_GAP_MS,
  holdRefusal,
  minutes,
  preDispatchRefusal,
  sentAnswerRefusal,
  type PostTarget,
} from "./post-rules.js";
import type { Outcome } from "./publish.js";
import { runsOf } from "./watch-runs.js";

export {
  FACTORY_POST,
  LANE_POST,
  POST_GAP_MS,
  holdRefusal,
  type PostTarget,
} from "./post-rules.js";

const REPO = "corekraft/kore";
const CALL_GAP_MS = 2000;
const STALE_LOCK_MS = 1_800_000;
const RECORD_BYTES = 6144;
const FLAG_FILE = "infra/environments/nonprod/flags/undercurrent.json";

export type PostInput = Pick<LaneReadInput, "runner" | "root"> & {
  fs: Pick<
    FileSystem,
    "readFile" | "writeFile" | "remove" | "exists" | "createFile" | "readdir"
  >;
  clock: Clock;
  env: CliDeps["env"];
  lanesDir?: string;
  acceptRun?: number;
};

export type LanePublishInput = LaneReadInput &
  PostInput & { dryRun: boolean; staleMs?: number };

function refused(line: string): Extract<Outcome, { ok: false }> {
  return { ok: false, stderr: [`${line}\n`] };
}

function setsFlagOn(text: string, flag: string): boolean {
  try {
    const file = JSON.parse(text) as { flags?: Record<string, unknown> } | null;
    return file?.flags?.[flag] === true;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return false;
    }
    throw error;
  }
}

async function offRefusal(
  input: PostInput,
  { flag }: PostTarget,
): Promise<Outcome | undefined> {
  const path = join(input.root, FLAG_FILE);
  const here =
    (await input.fs.exists(path)) &&
    setsFlagOn(await input.fs.readFile(path), flag);
  if (!here) {
    return refused(
      `Nothing is dispatched: ${path} does not set ${flag} to true, or the file is missing or is not JSON. Do not post while the flag is off or the file cannot be read. A flag goes on only after its proof is recorded: merge one change that sets it to true in that file and adds its entry, with that proof, to infra/activations.yaml.`,
    );
  }
  const main = await input.runner.run(
    "gh",
    [
      "api",
      `repos/${REPO}/contents/${FLAG_FILE}?ref=main`,
      "-H",
      "Accept: application/vnd.github.raw+json",
    ],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (main.code === TIMED_OUT) {
    return refused(
      `Nothing is dispatched: gh did not answer in 60 seconds, so ${FLAG_FILE} on main is not read. Run \`gh auth status\`, then run the command again.`,
    );
  }
  if (main.code !== 0) {
    return refused(
      `Nothing is dispatched: gh could not read ${FLAG_FILE} on main: ${main.stderr.trim()}. Run \`gh auth status\`, then run the command again.`,
    );
  }
  return setsFlagOn(main.stdout, flag)
    ? undefined
    : refused(
        `Nothing is dispatched: ${FLAG_FILE} on main does not set ${flag} to true, or is not JSON. A post needs true on main and in this checkout. A dry run prints the record.`,
      );
}

async function stampRefusal(
  input: PostInput,
  stamp: string,
  now: Date,
  { name, subject }: PostTarget,
): Promise<Outcome | undefined> {
  if (!(await input.fs.exists(stamp))) {
    return undefined;
  }
  const last = await input.fs.readFile(stamp);
  const at = Date.parse(last);
  if (Number.isNaN(at) || new Date(at).toISOString() !== last) {
    return refused(
      `Nothing is dispatched: ${stamp} holds no time, so the age of the last ${name} post is not known. If the last post is more than ${minutes(POST_GAP_MS)} old, delete the file and run the command again.`,
    );
  }
  const next = at + POST_GAP_MS;
  return now.getTime() < next
    ? refused(
        `The last ${name} post was at ${last}. ${subject} posts at most once in ${minutes(POST_GAP_MS)}. Run the command again after ${new Date(next).toISOString()}.`,
      )
    : undefined;
}

async function dispatchOf(
  input: PostInput,
  record: unknown,
  workflow: string,
  now: Date,
  stamp: string,
): Promise<Outcome | undefined> {
  await input.clock.sleep(CALL_GAP_MS);
  const held = await holdRefusal(input);
  if (held !== undefined) {
    return held;
  }
  const run = await input.runner.run(
    "gh",
    [
      "workflow",
      "run",
      workflow,
      "--repo",
      REPO,
      "--ref",
      "main",
      "-f",
      `record=${JSON.stringify(record)}`,
    ],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (run.code === TIMED_OUT) {
    await input.fs.writeFile(stamp, now.toISOString());
    const refusal = refused(
      `gh did not answer in 60 seconds, so ${workflow} may or may not be dispatched. The time of this try is recorded. Read the runs with \`gh run list --workflow ${workflow}\`. To post again, run the command after ${new Date(now.getTime() + POST_GAP_MS).toISOString()}.`,
    );
    return { ...refusal, maybeDispatched: true };
  }
  if (run.code !== 0) {
    return refused(
      `gh did not dispatch ${workflow}: ${run.stderr.trim()}. Run the command again after you fix that cause. If gh says that it is not signed in, run \`gh auth status\`.`,
    );
  }
  await input.fs.writeFile(stamp, now.toISOString());
  return undefined;
}

async function posted(
  input: PostInput,
  record: unknown,
  stamp: string,
  target: PostTarget,
): Promise<Outcome> {
  const { workflow } = target;
  const now = input.clock.now();
  const late = await stampRefusal(input, stamp, now, target);
  if (late !== undefined) {
    return late;
  }
  const listed = await runsOf(input.runner, workflow);
  if (typeof listed === "string") {
    return refused(
      `Nothing is dispatched: ${listed} Then run the command again.`,
    );
  }
  const early = await preDispatchRefusal(input, listed, target, now);
  if (early !== undefined) {
    return early;
  }
  const before = listed.reduce((max, run) => Math.max(max, run.databaseId), 0);
  const sent = await dispatchOf(input, record, workflow, now, stamp);
  if (sent !== undefined) {
    return sent;
  }
  const answer = await sentAnswerRefusal(
    input,
    workflow,
    before === 0 ? undefined : before,
  );
  if (answer !== undefined) {
    return answer;
  }
  return {
    ok: true,
    stdout: `Dispatched ${workflow}. Read the status of the post with \`gh run list --workflow ${workflow}\`.\n`,
  };
}

async function heldRefusal(
  input: PostInput,
  directory: string,
  mine: string,
  target: PostTarget,
): Promise<Outcome | undefined> {
  const now = input.clock.now().getTime();
  for (const name of await input.fs.readdir(directory)) {
    if (name === mine || !name.startsWith(target.lockPrefix)) {
      continue;
    }
    const since = Number(name.slice(target.lockPrefix.length));
    if (now - since < STALE_LOCK_MS) {
      return lockedOut(join(directory, name), since, target);
    }
    await input.fs.remove(join(directory, name));
  }
  return undefined;
}

function lockedOut(
  lock: string,
  since: number,
  { name, command }: PostTarget,
): Outcome {
  return refused(
    `Nothing is dispatched: the lock file ${lock} exists, so a ${name} post runs or a stopped one left the file. A run after ${new Date(since + STALE_LOCK_MS).toISOString()} takes the lock over by itself. Before that time, it is safe to delete ${lock} when no other ${command} run and no cockpit watch is active on this host. A stopped run may have posted and not written its time, so after a delete also wait ${minutes(POST_GAP_MS)} after that run. Then run the command again.`,
  );
}

export async function dispatchedOf(
  input: PostInput,
  record: unknown,
  target: PostTarget,
): Promise<Outcome> {
  const held = await holdRefusal(input);
  if (held !== undefined) {
    return held;
  }
  const off = await offRefusal(input, target);
  if (off !== undefined) {
    return off;
  }
  const directory = hostLocksDirectory(input.env);
  const started = input.clock.now();
  const mine = `${target.lockPrefix}${started.getTime()}`;
  const lock = join(directory, mine);
  try {
    await input.fs.createFile(lock, started.toISOString());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }
    return lockedOut(lock, started.getTime(), target);
  }
  try {
    return (
      (await heldRefusal(input, directory, mine, target)) ??
      (await posted(input, record, join(directory, target.stampFile), target))
    );
  } finally {
    await input.fs.remove(lock);
  }
}

function staleRefusal(
  { clock, staleMs }: LanePublishInput,
  lastActivityAt: string,
): Outcome | undefined {
  if (
    staleMs === undefined ||
    clock.now().getTime() - Date.parse(lastActivityAt) < staleMs
  ) {
    return undefined;
  }
  return refused(
    `Nothing is dispatched: the last activity of the lane, ${lastActivityAt}, is ${minutes(staleMs)} old or older, so the post is withheld and the screen marks the row silent. If the lane is active, update undercurrent-lead.state or handoff/undercurrent-lead.md, then run the command again.`,
  );
}

function sizeRefusal(record: object): Outcome | undefined {
  const bytes = Buffer.byteLength(JSON.stringify(record));
  if (bytes <= RECORD_BYTES) {
    return undefined;
  }
  return refused(
    `Nothing is dispatched: the lane record is ${bytes} bytes, and a lane record is at most ${RECORD_BYTES} bytes. Read what is long with \`harness cockpit lane-publish --dry-run\`, shorten the Cockpit lines in handoff/undercurrent-lead.md or the pull request titles, then run the command again.`,
  );
}

export async function lanePublishOf(input: LanePublishInput): Promise<Outcome> {
  const checked = await checkedLaneRecordOf(input);
  if (!checked.ok) {
    return checked;
  }
  const outcome: Outcome = input.dryRun
    ? { ok: true, stdout: `${JSON.stringify(checked.record, null, 2)}\n` }
    : (staleRefusal(input, checked.record.lastActivityAt) ??
      sizeRefusal(checked.record) ??
      (await dispatchedOf(input, checked.record, LANE_POST)));
  return withNotices(outcome, checked.notices);
}
