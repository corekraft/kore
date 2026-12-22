import { join } from "node:path";
import type { Clock } from "../runtime/index.js";
import { checkedLaneRecordOf, type LaneReadInput } from "./lane-publish.js";
import type { Outcome } from "./publish.js";

const REPO = "corekraft/kore";
const WORKFLOW = "cockpit-lane-post.yml";
const POST_GAP_MS = 600_000;
const CALL_GAP_MS = 2000;

export interface LanePublishInput extends LaneReadInput {
  clock: Clock;
  stateRoot: string;
  dryRun: boolean;
}

const refused = (line: string): Outcome => ({
  ok: false,
  stderr: [`${line}\n`],
});

async function dispatched(
  input: LanePublishInput,
  record: unknown,
): Promise<Outcome> {
  const stamp = join(input.stateRoot, ".kore/cockpit/lane-posted-at");
  const now = input.clock.now();
  if (await input.fs.exists(stamp)) {
    const last = await input.fs.readFile(stamp);
    const next = Date.parse(last) + POST_GAP_MS;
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
