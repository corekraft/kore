import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

const FLAG = "undercurrent.cockpit-lane-publish";
const HAND_POST = "https://github.com/corekraft/kore/actions/runs/50994693746";
const SIZE_GUARD = "https://github.com/corekraft/kore/issues/8199";

async function json<T>(path: string): Promise<T> {
  return JSON.parse(
    await readFile(new URL(`../../../../${path}`, import.meta.url), "utf8"),
  ) as T;
}

interface Activation {
  flag: string;
  environment: string;
  proof: string;
  limit?: string;
}

async function nonprodActivation(): Promise<Activation | undefined> {
  const { activations } = await json<{ activations: Activation[] }>(
    "infra/activations.yaml",
  );
  return activations.find(
    (entry) => entry.flag === FLAG && entry.environment === "nonprod",
  );
}

test("nonprod turns the lane publisher of undercurrent on", async () => {
  const { flags } = await json<{ flags: Record<string, boolean> }>(
    "infra/environments/nonprod/flags/undercurrent.json",
  );
  assert.equal(flags[FLAG], true);
});

test("the activation of the lane publisher in nonprod names the hand post and the dry run as its proof", async () => {
  assert.equal(
    (await nonprodActivation())?.proof,
    `hand post of the record that the command built, ${HAND_POST} (202), and a dry run on main 2250932b6`,
  );
});

test("the activation of the lane publisher in nonprod states the limit that holds until the size guard lands", async () => {
  assert.equal(
    (await nonprodActivation())?.limit,
    `At most 5 lane names of at most 6 KiB each are posted to nonprod until ${SIZE_GUARD} closes. Only the lane undercurrent posts on a schedule, by harness cockpit watch, at most once in 4 minutes.`,
  );
});
