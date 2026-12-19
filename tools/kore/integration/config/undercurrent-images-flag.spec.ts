import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

const OVERLAYS = ["local", "vps", "managed-example", "nonprod", "prod"];

test("undercurrent-images is declared false in every overlay, prod included, so the Undercurrent images stay dark", async () => {
  for (const environment of OVERLAYS) {
    const { environment: overlay } = await loadRepository(environment);
    expect(overlay.features?.["undercurrent-images"], environment).toBe(false);
  }
});

test("undercurrent-images is a feature flag declared in flags.yaml for every overlay", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, "undercurrent-images");
  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(OVERLAYS);
});
