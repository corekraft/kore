import { join } from "node:path";
import {
  hostLocksDirectory,
  type CliDeps,
  type Clock,
  type FileSystem,
} from "../runtime/index.js";
import { checkedLaneRecordOf, type LaneReadInput } from "./lane-publish.js";
import type { Outcome } from "./publish.js";

const REPO = "corekraft/kore";
const WORKFLOW = "cockpit-lane-post.yml";
const POST_GAP_MS = 600_000;
const CALL_GAP_MS = 2000;
const PUBLISH_FLAG = "undercurrent.cockpit-lane-publish";
const FLAG_FILE = "infra/environments/nonprod/flags/undercurrent.json";
const LOCK_FILE = "cockpit-lane-post.lock";
const STAMP_FILE = "cockpit-lane-posted-at";

export interface LanePublishInput extends LaneReadInput {
  fs: LaneReadInput["fs"] & Pick<FileSystem, "createFile">;
  clock: Clock;
  env: CliDeps["env"];
  dryRun: boolean;
}

const refused = (line: string): Outcome => ({
  ok: false,
  stderr: [`${line}\n`],
});

function setsFlagOn(text: string): boolean {
  try {
    const file = JSON.parse(text) as { flags?: Record<string, unknown> } | null;
    return file?.flags?.[PUBLISH_FLAG] === true;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return false;
    }
    throw error;
  }
}

async function offRefusal(
  input: LanePublishInput,
): Promise<Outcome | undefined> {
  const path = join(input.root, FLAG_FILE);
  const here =
    (await input.fs.exists(path)) && setsFlagOn(await input.fs.readFile(path));
  if (!here) {
    return refused(
      `Nothing is dispatched: ${path} does not set ${PUBLISH_FLAG} to true, or the file is missing or is not JSON. To turn the post on, first record a proof of the post. Then merge one change that sets the flag to true in that file and adds its entry, with that proof, to infra/activations.yaml. A dry run prints the record while the flag is off.`,
    );
  }
  const main = await input.runner.run("gh", [
    "api",
    `repos/${REPO}/contents/${FLAG_FILE}?ref=main`,
    "-H",
    "Accept: application/vnd.github.raw+json",
  ]);
  if (main.code !== 0) {
    return refused(
      `Nothing is dispatched: gh could not read ${FLAG_FILE} on main: ${main.stderr.trim()}. Run \`gh auth status\`, then run the command again.`,
    );
  }
  return setsFlagOn(main.stdout)
    ? undefined
    : refused(
        `Nothing is dispatched: ${FLAG_FILE} on main does not set ${PUBLISH_FLAG} to true, or is not JSON. A post needs true on main and in this checkout. A dry run prints the record.`,
      );
}

async function posted(
  input: LanePublishInput,
  record: unknown,
  stamp: string,
): Promise<Outcome> {
  const now = input.clock.now();
  if (await input.fs.exists(stamp)) {
    const last = await input.fs.readFile(stamp);
    const at = Date.parse(last);
    if (Number.isNaN(at) || new Date(at).toISOString() !== last) {
      return refused(
        `Nothing is dispatched: ${stamp} holds no time, so the age of the last lane post is not known. If the last post is more than 10 minutes old, delete the file and run the command again.`,
      );
    }
    const next = at + POST_GAP_MS;
    if (now.getTime() < next) {
      return refused(
        `The last lane post was at ${last}. A lane posts at most once in 10 minutes. Run the command again after ${new Date(next).toISOString()}.`,
      );
    }
  }
  await input.clock.sleep(CALL_GAP_MS);
  const run = await input.runner.run("gh", [
    "workflow",
    "run",
    WORKFLOW,
    "--repo",
    REPO,
    "--ref",
    "main",
    "-f",
    `record=${JSON.stringify(record)}`,
  ]);
  if (run.code !== 0) {
    return refused(
      `gh did not dispatch ${WORKFLOW}: ${run.stderr.trim()}. Run \`gh auth status\`, then run the command again.`,
    );
  }
  await input.fs.writeFile(stamp, now.toISOString());
  return {
    ok: true,
    stdout: `Dispatched ${WORKFLOW}. Read the status of the post with \`gh run list --workflow ${WORKFLOW}\`.\n`,
  };
}

async function dispatched(
  input: LanePublishInput,
  record: unknown,
): Promise<Outcome> {
  const off = await offRefusal(input);
  if (off !== undefined) {
    return off;
  }
  const directory = hostLocksDirectory(input.env);
  const lock = join(directory, LOCK_FILE);
  try {
    await input.fs.createFile(lock, input.clock.now().toISOString());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }
    return refused(
      `Nothing is dispatched: the lock file ${lock} exists, so a lane post runs or a stopped one left the file. It is safe to delete ${lock} when no other lane-publish run is active on this host. A stopped run may have posted and not written its time, so also wait 10 minutes after it. Then run the command again.`,
    );
  }
  try {
    return await posted(input, record, join(directory, STAMP_FILE));
  } finally {
    await input.fs.remove(lock);
  }
}

export async function lanePublishOf(input: LanePublishInput): Promise<Outcome> {
  const checked = await checkedLaneRecordOf(input);
  if (!checked.ok) {
    return checked;
  }
  return input.dryRun
    ? { ok: true, stdout: `${JSON.stringify(checked.record, null, 2)}\n` }
    : dispatched(input, checked.record);
}
