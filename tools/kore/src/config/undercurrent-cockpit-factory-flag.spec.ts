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

test("the activation of the factory record in nonprod states that only lanes are trimmed, and the largest record the schema allows", async () => {
  const { activations } = await json<{ activations: Activation[] }>(
    "infra/activations.yaml",
  );
  const schema = await json<{ "x-maxFileBytes": number }>(
    "apps/undercurrent/schema/factory-record.schema.json",
  );
  const limit = activations.find(
    (entry) => entry.flag === FLAG && entry.environment === "nonprod",
  )?.limit;
  assert.equal(
    limit,
    `Only lanes are trimmed at 64 KiB. Services, plans, changes and the factory block are never trimmed. The route refuses a factory record above ${schema["x-maxFileBytes"]} bytes.`,
  );
});
