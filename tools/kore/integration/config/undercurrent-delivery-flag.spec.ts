import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import {
  flagsOn,
  flagsOnByEnvironment,
  overlaysWithFlagsOn,
} from "./flags-on-by-environment-support.js";

test("undercurrent-delivery is a feature flag for local, vps, nonprod and prod, requires platform-argocd-delivery, is on in local, is off in vps, and is on in nonprod and prod only where flagsOnByEnvironment lists it", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, "undercurrent-delivery");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps", "nonprod", "prod"]);
  assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
  const local = await loadRepository("local");
  assert.equal(local.environment.features?.["undercurrent-delivery"], true);
  const vps = await loadRepository("vps");
  assert.equal(vps.environment.features?.["undercurrent-delivery"], false);
  for (const name of overlaysWithFlagsOn) {
    const repository = await loadRepository(name);
    const listed = flagsOnByEnvironment[name].includes("undercurrent-delivery");
    if (name === "prod") {
      assert.ok(
        listed ||
          !flagsOn(repository.environment.features).includes(
            "undercurrent-delivery",
          ),
        "prod undercurrent-delivery is on but flagsOnByEnvironment does not list it",
      );
    } else {
      assert.equal(
        repository.environment.features?.["undercurrent-delivery"],
        listed,
        name,
      );
    }
  }
  const managed = await loadRepository("managed-example");
  assert.equal(
    managed.environment.features?.["undercurrent-delivery"],
    undefined,
    "managed-example",
  );
});
