import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  flagsAwaitingNonprodActivation,
  flagsOn,
  flagsOnByEnvironment,
  nonprodListMismatch,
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
        assert.ok(
          !nonprodListMismatch(flag, listed, environment.features?.[flag]),
          `nonprod ${flag}: the list says ${listed} but the overlay says ${environment.features?.[flag]}`,
        );
      }
    }
  }
});

test("a nonprod flag listed while its overlay keeps it off fails the check, unless the flag waits for its activation", () => {
  assert.equal(
    nonprodListMismatch(
      "app-image-ghcr-pull",
      true,
      false,
      flagsAwaitingNonprodActivation,
    ),
    true,
  );
  assert.equal(
    nonprodListMismatch(
      "golden-path-databases",
      true,
      false,
      flagsAwaitingNonprodActivation,
    ),
    false,
  );
});

test("the flag that waits for its nonprod activation is still off in the nonprod overlay, so the exception ends when the activation merges", async () => {
  const { environment } = await loadRepository("nonprod");
  for (const flag of flagsAwaitingNonprodActivation) {
    assert.notEqual(
      environment.features?.[flag],
      true,
      `${flag} waits for its nonprod activation, but the nonprod overlay already turns it on: remove it from flagsAwaitingNonprodActivation`,
    );
  }
});
