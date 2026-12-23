import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

const OVERLAYS = ["local", "vps", "managed-example", "nonprod", "prod"];
const LANES_FLAGS = ["lanes-images", "lanes-delivery"];

test.each(LANES_FLAGS)(
  "%s is false in every overlay, so no run changes until a later change turns it on",
  async (flag) => {
    for (const environment of OVERLAYS) {
      const { environment: overlay } = await loadRepository(environment);
      expect(overlay.features?.[flag], `${flag} in ${environment}`).toBe(
        false,
      );
    }
  },
);

test.each(LANES_FLAGS)(
  "%s is a feature flag declared in flags.yaml for every overlay",
  async (flag) => {
    const { flags } = await loadRepository("vps");
    const entry = flagEntry(flags, flag);
    expect(entry?.kind).toBe("feature");
    expect(entry?.applies).toEqual(OVERLAYS);
  },
);
