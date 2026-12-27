import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

const FLAG = "undercurrent.cockpit-lanes";
const SIZE_GUARD = "https://github.com/corekraft/kore/issues/8199";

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
    `At most 3 lane names are posted to nonprod, and no lane posts on a schedule, until ${SIZE_GUARD} lands.`,
  );
});
