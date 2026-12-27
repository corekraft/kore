import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

const OVERLAYS = ["local", "vps", "managed-example", "nonprod", "prod"];
const FLAG = "agent-runtime-images";

test("agent-runtime-images is false in every overlay, so the agent-runtime image publish stays dark until the owner turns it on", async () => {
  for (const environment of OVERLAYS) {
    const { environment: overlay } = await loadRepository(environment);
    expect(overlay.features?.[FLAG], `${FLAG} in ${environment}`).toBe(false);
  }
});

test("agent-runtime-images is a feature flag declared in flags.yaml for every overlay", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, FLAG);
  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(OVERLAYS);
});
