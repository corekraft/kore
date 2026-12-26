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
import type { Outcome } from "./publish.js";

const REPO = "corekraft/kore";
export const POST_GAP_MS = 240_000;
const MINUTE_MS = 60_000;
const CALL_GAP_MS = 2000;
const STALE_LOCK_MS = 1_800_000;
const minutes = (ms: number) => `${ms / MINUTE_MS} minutes`;
const RECORD_BYTES = 6144;
const FLAG_FILE = "infra/environments/nonprod/flags/undercurrent.json";

export interface PostTarget {
  flag: string;
  workflow: string;
  command: string;
  name: string;
  subject: string;
  lockPrefix: string;
  stampFile: string;
}

export const LANE_POST: PostTarget = {
  flag: "undercurrent.cockpit-lane-publish",
  workflow: "cockpit-lane-post.yml",
  command: "lane-publish",
  name: "lane",
  subject: "A lane",
  lockPrefix: "cockpit-lane-post.lock.",
  stampFile: "cockpit-lane-posted-at",
};

export const FACTORY_POST: PostTarget = {
  flag: "undercurrent.cockpit-factory",
  workflow: "cockpit-factory-post.yml",
  command: "factory-publish",
  name: "factory",
  subject: "The factory",
  lockPrefix: "cockpit-factory-post.lock.",
  stampFile: "cockpit-factory-posted-at",
};

export type PostInput = Pick<LaneReadInput, "runner" | "root"> & {
  fs: Pick<
    FileSystem,
    "readFile" | "writeFile" | "remove" | "exists" | "createFile" | "readdir"
  >;
  clock: Clock;
  env: CliDeps["env"];
};

export type LanePublishInput = LaneReadInput &
  PostInput & { dryRun: boolean; staleMs?: number };

const refused = (line: string): Extract<Outcome, { ok: false }> => ({
  ok: false,
  stderr: [`${line}\n`],
});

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

async function posted(
  input: PostInput,
  record: unknown,
  stamp: string,
  { workflow, name, subject }: PostTarget,
): Promise<Outcome> {
  const now = input.clock.now();
  if (await input.fs.exists(stamp)) {
    const last = await input.fs.readFile(stamp);
    const at = Date.parse(last);
    if (Number.isNaN(at) || new Date(at).toISOString() !== last) {
      return refused(
        `Nothing is dispatched: ${stamp} holds no time, so the age of the last ${name} post is not known. If the last post is more than ${minutes(POST_GAP_MS)} old, delete the file and run the command again.`,
      );
    }
    const next = at + POST_GAP_MS;
    if (now.getTime() < next) {
      return refused(
        `The last ${name} post was at ${last}. ${subject} posts at most once in ${minutes(POST_GAP_MS)}. Run the command again after ${new Date(next).toISOString()}.`,
      );
    }
  }
  await input.clock.sleep(CALL_GAP_MS);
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
