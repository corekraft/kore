import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("undercurrent-images is declared false in the vps overlay, so the Undercurrent images stay dark", async () => {
  const { environment } = await loadRepository("vps");
  expect(environment.features?.["undercurrent-images"]).toBe(false);
});

test("undercurrent-images is a feature flag that applies to vps alone", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, "undercurrent-images");
  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(["vps"]);
});

test("undercurrent-images is in no prod overlay and no nonprod overlay, so prod renders as before", async () => {
  for (const environment of ["prod", "nonprod"]) {
    const loaded = await loadRepository(environment);
    expect(
      loaded.environment.features?.["undercurrent-images"],
      environment,
    ).toBeUndefined();
  }
});
