import assert from "node:assert/strict";
import { test } from "vitest";
import {
  chartDeliveryValues,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";

const flag = "argocd-core-sync-waves";

const digest = (n: number) => `sha256:${n.toString(16).repeat(64)}`;

const lockOf = (names: string[]) => ({
  version: 1,
  authorizedSigners: ["s"],
  entries: Object.fromEntries(
    names.map((name, index) => [
      name,
      {
        chart: `reg.example:5000/charts/${name}`,
        version: "0.0.0-0123456789ab",
        digest: digest(index + 1),
        signer: "s",
      },
    ]),
  ),
});

const withFlag = (
  repository: Repository,
  value: boolean | undefined,
): Repository => {
  const { [flag]: _omitted, ...others } = repository.environment.features ?? {};
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: value === undefined ? others : { ...others, [flag]: value },
    },
  };
};

const sixConfigurationReleases = [
  "opa-authorizer",
  "kore-postgresql-api",
  "kore-policy-templates",
  "kore-policy-constraints",
  "kore-local-tls",
  "kore-platform-config",
];

const platformUpOrder = [
  "kore-local-tls",
  "kore-policy-templates",
  "kore-policy-constraints",
  "kore-postgresql-api",
  "opa-authorizer",
  "kore-platform-config",
];

test("with argocd-core-sync-waves on in nonprod, the delivery values order the six configuration releases in the platform-up order", async () => {
  const nonprod = withFlag(await loadRepository("nonprod"), true);
  const values = chartDeliveryValues(nonprod, lockOf(sixConfigurationReleases));
  assert.deepEqual(values.releaseOrder, platformUpOrder);
});

test.each(["nonprod", "prod"])(
  "with argocd-core-sync-waves off in %s, the delivery values carry no release order",
  async (environment) => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.[flag], false);
    const values = chartDeliveryValues(
      repository,
      lockOf(sixConfigurationReleases),
    );
    assert.equal("releaseOrder" in values, false);
  },
);

test.each(["nonprod", "prod"])(
  "with argocd-core-sync-waves off in %s, the delivery values equal those of an overlay that never names the flag",
  async (environment) => {
    const repository = await loadRepository(environment);
    const lock = lockOf(sixConfigurationReleases);
    assert.deepEqual(
      chartDeliveryValues(repository, lock),
      chartDeliveryValues(withFlag(repository, undefined), lock),
    );
  },
);
