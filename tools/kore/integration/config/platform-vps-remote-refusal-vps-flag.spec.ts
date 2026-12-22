import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";

const FLAG = "platform-vps-remote-refusal";

async function json<T>(path: string): Promise<T> {
  return JSON.parse(
    await readFile(new URL(`../../../../${path}`, import.meta.url), "utf8"),
  ) as T;
}

interface Activation {
  flag: string;
  environment: string;
}

test("the vps overlay turns platform-vps-remote-refusal on, so a vps run without --on-host refuses", async () => {
  const { features } = await json<{ features: Record<string, boolean> }>(
    "infra/environments/vps/environment.yaml",
  );
  assert.equal(features[FLAG], true);
});

test("the activation of platform-vps-remote-refusal in vps is recorded in the activations file", async () => {
  const { activations } = await json<{ activations: Activation[] }>(
    "infra/activations.yaml",
  );
  const entry = activations.find(
    (activation) =>
      activation.flag === FLAG && activation.environment === "vps",
  );
  assert.notEqual(
    entry,
    undefined,
    `No activation entry names ${FLAG} in vps. Add one to infra/activations.yaml with flag, environment, activatedAt and proof.`,
  );
});
