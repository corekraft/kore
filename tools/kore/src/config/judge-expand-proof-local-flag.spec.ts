import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

const FLAG = "judge-expand-proof";

async function json<T>(path: string): Promise<T> {
  return JSON.parse(
    await readFile(new URL(`../../../../${path}`, import.meta.url), "utf8"),
  ) as T;
}

interface Activation {
  flag: string;
  environment: string;
}

test("local turns judge-expand-proof on", async () => {
  const { features } = await json<{ features: Record<string, boolean> }>(
    "infra/environments/local/environment.yaml",
  );
  assert.equal(features[FLAG], true);
});

test("the activation of judge-expand-proof in local is recorded in the activations file", async () => {
  const { activations } = await json<{ activations: Activation[] }>(
    "infra/activations.yaml",
  );
  const entry = activations.find(
    (activation) =>
      activation.flag === FLAG && activation.environment === "local",
  );
  assert.notEqual(
    entry,
    undefined,
    `No activation entry names ${FLAG} in local. Add one to infra/activations.yaml with flag, environment, activatedAt and proof.`,
  );
});
