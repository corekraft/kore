import assert from "node:assert/strict";
import { expect, test } from "vitest";
import {
  flagManifestErrors,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";

const flag = "cockpit-uptime-publisher";

function entryOf(repository: Repository) {
  const entry = repository.flags.flags.find(({ name }) => name === flag);
  assert.ok(entry, `${flag} is declared in infra/catalog/flags.yaml`);
  return entry;
}

async function withFlags(
  overlay: string,
  features: Record<string, boolean>,
): Promise<Repository> {
  const base = await loadRepository(overlay);
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...features },
    },
  };
}

test("the uptime publisher flag is a feature for nonprod and prod only, and requires the prober and the sealed credential", async () => {
  const entry = entryOf(await loadRepository("nonprod"));
  expect(entry.kind).toBe("feature");
  expect(entry.applies).toEqual(["nonprod", "prod"]);
  expect(entry.requires).toEqual(["canary-prober", "sealed-secret-delivery"]);
  expect(entry.pending).toBeUndefined();
  expect(entry.notApplicable).toBeUndefined();
});

test("the uptime publisher flag is off in the nonprod and prod overlays, so no run changes until it is turned on", async () => {
  for (const overlay of ["nonprod", "prod"]) {
    const repository = await loadRepository(overlay);
    expect(repository.environment.features?.[flag]).toBe(false);
  }
});

test("turning the uptime publisher flag on while canary-prober is off is refused, naming both flags", async () => {
  const repository = await withFlags("nonprod", {
    [flag]: true,
    "canary-prober": false,
  });
  expect(flagManifestErrors(repository).join("\n")).toMatch(
    /flag cockpit-uptime-publisher is on in the nonprod overlay but requires canary-prober/,
  );
});
