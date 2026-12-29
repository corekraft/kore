import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

const FLAG = "golden-path-digest-pr";

test("golden-path-digest-pr is a feature flag that applies to local and nonprod", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, FLAG);

  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(["local", "nonprod"]);
});

test("a nonprod overlay may declare the flag off and be valid", async () => {
  const base = await loadRepository("nonprod");

  const features = { ...base.environment.features, [FLAG]: false };
  const repository = {
    ...base,
    environment: { ...base.environment, features },
  };

  expect(repository.environment.features?.[FLAG]).toBe(false);
  expect(await rejectionOf(repository)).toBe("");
});
