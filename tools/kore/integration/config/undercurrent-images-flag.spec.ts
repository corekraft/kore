import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

const OVERLAYS = ["local", "vps", "managed-example", "nonprod", "prod"];

test("undercurrent-images is true in nonprod only and false in every other overlay, prod included, so the Undercurrent images build in nonprod and stay dark elsewhere", async () => {
  for (const environment of OVERLAYS) {
    const { environment: overlay } = await loadRepository(environment);
    expect(overlay.features?.["undercurrent-images"], environment).toBe(
      environment === "nonprod",
    );
  }
});

test("undercurrent-images is a feature flag declared in flags.yaml for every overlay", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, "undercurrent-images");
  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(OVERLAYS);
});
