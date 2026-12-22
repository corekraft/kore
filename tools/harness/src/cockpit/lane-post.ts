import { join } from "node:path";
import type { Clock } from "../runtime/index.js";
import { checkedLaneRecordOf, type LaneReadInput } from "./lane-publish.js";
import type { Outcome } from "./publish.js";

const REPO = "corekraft/kore";
const WORKFLOW = "cockpit-lane-post.yml";
const POST_GAP_MS = 600_000;
const CALL_GAP_MS = 2000;
const FLAG = "undercurrent.cockpit-lane-publish";
const FLAG_FILE = "infra/environments/nonprod/flags/undercurrent.json";

export interface LanePublishInput extends LaneReadInput {
  clock: Clock;
  stateRoot: string;
  dryRun: boolean;
}

const refused = (line: string): Outcome => ({
  ok: false,
  stderr: [`${line}\n`],
});

async function postIsOn(
  input: LanePublishInput,
  path: string,
): Promise<boolean> {
  if (!(await input.fs.exists(path))) {
    return false;
  }
  const text = await input.fs.readFile(path);
  try {
    const file = JSON.parse(text) as { flags?: Record<string, unknown> } | null;
    return file?.flags?.[FLAG] === true;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return false;
    }
    throw error;
  }
}

async function dispatched(
  input: LanePublishInput,
  record: unknown,
): Promise<Outcome> {
  const flagFile = join(input.root, FLAG_FILE);
  if (!(await postIsOn(input, flagFile))) {
    return refused(
      `Nothing is dispatched: ${flagFile} does not set ${FLAG} to true, or the file is missing or is not JSON. To turn the post on, first record a proof of the post. Then merge one change that sets the flag to true in that file and adds its entry, with that proof, to infra/activations.yaml. A dry run prints the record while the flag is off.`,
    );
  }
  const stamp = join(input.stateRoot, ".kore/cockpit/lane-posted-at");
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

export async function lanePublishOf(input: LanePublishInput): Promise<Outcome> {
  const checked = await checkedLaneRecordOf(input);
  if (!checked.ok) {
    return checked;
  }
  return input.dryRun
    ? { ok: true, stdout: `${JSON.stringify(checked.record, null, 2)}\n` }
    : dispatched(input, checked.record);
}
