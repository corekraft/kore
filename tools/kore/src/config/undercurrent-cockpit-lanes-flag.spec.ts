import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

const FLAG = "undercurrent.cockpit-lanes";
const SIZE_GUARD = "https://github.com/corekraft/kore/issues/8199";
const RAISE = `${SIZE_GUARD}#issuecomment-7965365657`;

async function json<T>(path: string): Promise<T> {
  return JSON.parse(
    await readFile(new URL(`../../../../${path}`, import.meta.url), "utf8"),
  ) as T;
}

interface Activation {
  flag: string;
  environment: string;
  limit?: string;
}

test("nonprod turns the cockpit lanes of undercurrent on", async () => {
  const { flags } = await json<{ flags: Record<string, boolean> }>(
    "infra/environments/nonprod/flags/undercurrent.json",
  );
  assert.equal(flags[FLAG], true);
});

test("the activation of the cockpit lanes in nonprod states the limit that holds until the size guard lands", async () => {
  const { activations } = await json<{ activations: Activation[] }>(
    "infra/activations.yaml",
  );
  const limit = activations.find(
    (entry) => entry.flag === FLAG && entry.environment === "nonprod",
  )?.limit;
  assert.equal(
    limit,
    `At most five lane names are posted to nonprod: undercurrent, agent-runtime, lanes, identity and secrets, and no sixth. Each record is at most 16384 bytes; at most 6144 bytes when the flag undercurrent.cockpit-lane-limits is on. harness cockpit lane-publish and harness cockpit watch refuse a larger record of the lane undercurrent before the dispatch. The leads of the other lanes check that size before each post with a check that is not in this repository, and the ingest route refuses a lane record above 6144 bytes when the flag undercurrent.cockpit-lane-limits is on. All posts stop if a post answers anything but 202 or the screen stops reading. The watch does not see the screen, so the operator stops it with cockpit-post.hold when the screen stops reading. No lane posts on a schedule, except the lane undercurrent, by harness cockpit watch, at most once in 4 minutes. owner-main decided this exception on 2026-12-24. These limits hold until ${SIZE_GUARD} lands. owner-relay, acting owner-main, raised the limit from 3 names on 2026-12-22: ${RAISE}`,
  );
});
