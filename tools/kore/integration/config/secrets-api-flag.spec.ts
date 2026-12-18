import { expect, test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

const flag = "secrets-api";
const overlays = ["vps", "nonprod", "prod"];

test("secrets-api is declared off in every overlay it applies to", async () => {
  for (const environment of overlays) {
    const repository = await loadRepository(environment);
    expect(repository.environment.features?.[flag], environment).toBe(false);
  }
});

test("secrets-api is a feature flag that applies to vps, nonprod and prod, and stays off local and managed-example", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual([
    "local",
    "vps",
    "managed-example",
    "nonprod",
    "prod",
  ]);
  expect(entry?.notApplicable).toEqual(["local", "managed-example"]);
});

test("secrets-api is declared once in the flag catalog, with a reason that names the secrets domain", async () => {
  const { flags } = await loadRepository("local");
  expect(flags.flags.filter((entry) => entry.name === flag)).toHaveLength(1);
  expect(flagEntry(flags, flag)?.reason).toMatch(/secrets API/);
});
