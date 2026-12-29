import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

const OVERLAYS = ["local", "vps", "managed-example", "nonprod", "prod"];
const FLAG = "agent-runtime-images";

test("agent-runtime-images is on in nonprod only, so a push to main publishes the agent-runtime image", async () => {
  for (const environment of OVERLAYS) {
    const { environment: overlay } = await loadRepository(environment);
    expect(overlay.features?.[FLAG], `${FLAG} in ${environment}`).toBe(
      environment === "nonprod",
    );
  }
});

test("the earlier activation of agent-runtime-images in nonprod stays in the activations file", async () => {
  const { activations } = JSON.parse(
    await readFile(
      new URL("../../../../infra/activations.yaml", import.meta.url),
      "utf8",
    ),
  ) as { activations: { flag: string; environment: string }[] };

  expect(activations).toContainEqual(
    expect.objectContaining({ flag: FLAG, environment: "nonprod" }),
  );
});

test("agent-runtime-images is a feature flag declared in flags.yaml for every overlay", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, FLAG);
  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(OVERLAYS);
});
