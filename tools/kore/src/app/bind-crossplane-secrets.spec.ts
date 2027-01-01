import { expect, test } from "vitest";
import type { Component, Repository } from "../config/index.js";
import { fakeRepository, fakeRunner } from "./app-support.js";
import { bindCrossplaneSecrets } from "./install.js";

const grants = {
  name: "kore-grants-certificate",
  namespace: "grants",
  applicationNamespace: true,
  featureFlag: "grants-service",
} as Component;

function loaded(features: Record<string, boolean>): Repository {
  return {
    ...fakeRepository({ features }),
    catalog: { components: [grants] },
  } as unknown as Repository;
}

test("kore app up grants refuses the Crossplane Secret role while grants-service is off in the loaded environment, as on main", async () => {
  await expect(
    bindCrossplaneSecrets(
      loaded({ "grants-service": false }),
      fakeRunner().runner,
      "grants",
    ),
  ).rejects.toThrow(
    "refusing to grant Crossplane Secret access in platform namespace grants",
  );
});

test("kore app up grants binds the Crossplane Secret role while grants-service is on in the loaded environment", async () => {
  const { run, runner } = fakeRunner();
  await bindCrossplaneSecrets(
    loaded({ "grants-service": true }),
    runner,
    "grants",
  );
  expect(run).toHaveBeenCalledTimes(1);
});
