import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("undercurrent-images is declared false in the local, vps and nonprod overlays, so the Undercurrent images stay dark", async () => {
  for (const environment of ["local", "vps", "nonprod"]) {
    const { environment: overlay } = await loadRepository(environment);
    expect(overlay.features?.["undercurrent-images"], environment).toBe(false);
  }
});

test("undercurrent-images is a feature flag that applies to local, vps and nonprod", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, "undercurrent-images");
  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(["local", "vps", "nonprod"]);
});

test("undercurrent-images is in no prod overlay, so prod renders as before", async () => {
  const { environment } = await loadRepository("prod");
  expect(environment.features?.["undercurrent-images"]).toBeUndefined();
});
