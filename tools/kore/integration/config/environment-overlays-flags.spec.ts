import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import {
  flagsOn,
  flagsOnByEnvironment,
  overlaysWithFlagsOn,
} from "./flags-on-by-environment-support.js";

test("every feature flag of the nonprod and prod overlays is on only where flagsOnByEnvironment lists it", async () => {
  for (const name of overlaysWithFlagsOn) {
    const { environment } = await loadRepository(name);
    const unlisted = flagsOn(environment.features).filter(
      (flag) => !flagsOnByEnvironment[name].includes(flag),
    );
    assert.deepEqual(
      unlisted,
      [],
      `${name} turns on flags that flagsOnByEnvironment does not list: ${unlisted.join(", ")}`,
    );
  }
});

test("the nonprod and prod overlays declare the Undercurrent flags and the shared gateway, each one on only where flagsOnByEnvironment lists it", async () => {
  const declared = [
    "undercurrent-delivery",
    "golden-path-databases",
    "in-cluster-ca",
    "platform-shared-gateway",
  ];
  for (const name of overlaysWithFlagsOn) {
    const { environment } = await loadRepository(name);
    for (const flag of declared) {
      const listed = flagsOnByEnvironment[name].includes(flag);
      if (name === "prod") {
        assert.ok(
          listed || !flagsOn(environment.features).includes(flag),
          `prod ${flag} is on but flagsOnByEnvironment does not list it`,
        );
      } else {
        assert.equal(environment.features?.[flag], listed, `${name} ${flag}`);
      }
    }
  }
});

test("every feature the nonprod and prod overlays declare applies to that overlay in the flag catalog", async () => {
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name);
    for (const flag of Object.keys(repository.environment.features ?? {})) {
      const entry = flagEntry(repository.flags, flag);
      assert.ok(
        entry?.applies.includes(name),
        `${flag} does not apply to ${name}`,
      );
    }
  }
});
