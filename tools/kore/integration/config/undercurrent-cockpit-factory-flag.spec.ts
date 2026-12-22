import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

const FLAG = "undercurrent.cockpit-factory";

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

test("nonprod turns the factory record of undercurrent on", async () => {
  const { flags } = await json<{ flags: Record<string, boolean> }>(
    "infra/environments/nonprod/flags/undercurrent.json",
  );
  assert.equal(flags[FLAG], true);
});

test("the activation of the factory record in nonprod states that only lanes are trimmed at 64 KiB", async () => {
  const { activations } = await json<{ activations: Activation[] }>(
    "infra/activations.yaml",
  );
  const limit = activations.find(
    (entry) => entry.flag === FLAG && entry.environment === "nonprod",
  )?.limit;
  assert.equal(
    limit,
    "Only lanes are trimmed at 64 KiB. Services, plans, changes and the factory block are never trimmed, and the largest factory block is 4480 bytes.",
  );
});
