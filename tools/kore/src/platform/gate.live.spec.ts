import assert from "node:assert/strict";
import test from "node:test";
import { assertExpectedCluster } from "../cluster/index.js";
import { loadRepository } from "../config/index.js";
import { featureEnabled, findRoot } from "../config/index.js";
import { ProcessRunner, liveEnvironment } from "../runtime/index.js";
import {
  admissionGateName,
  admissionGateResource,
  readAdmissionGate,
} from "./admission-gate.js";
import { assertRbac, proveAdmission } from "./gate-live-support.js";
import { kubectl } from "./gate-live.js";

const live = {
  concurrency: false,
  skip:
    process.env.KORE_RUN_LIVE !== "1"
      ? "set KORE_RUN_LIVE=1 to opt into a live local profile"
      : false,
  timeout: 10 * 60 * 1000,
};

test(
  "non-administrators cannot write the gate, evidence or activation, and a closed gate denies application workloads until bootstrap opens it",
  live,
  async () => {
    const repository = await loadRepository(
      liveEnvironment(),
      await findRoot(),
    );
    const runner = new ProcessRunner();
    await assertExpectedCluster(repository, runner);
    const cluster = { repository, runner };
    const image = repository.approved.images[0]?.image;
    assert.ok(image, "the catalog approves at least one image");
    const before = await readAdmissionGate(repository, runner);
    assert.ok(before, "run kore local up first: the platform gate must exist");
    const gateJson = await kubectl(cluster, [
      "get",
      admissionGateResource,
      admissionGateName,
      "--output",
      "json",
    ]);
    const { spec } = JSON.parse(gateJson.output) as {
      spec: { parameters: { platformNamespaces: string[] } };
    };
    const platformNamespaces = spec.parameters.platformNamespaces;
    const grantsListed = platformNamespaces.includes("grants");
    assert.ok(
      platformNamespaces.includes("keycloak") &&
        grantsListed ===
          !featureEnabled(repository.environment, "grants-service"),
      `the platform gate must list keycloak, and list grants exactly when grants-service is off, but it lists ${JSON.stringify(platformNamespaces)}: rerun kore platform up to apply the gate`,
    );

    await assertRbac(cluster);
    await proveAdmission(cluster, image);

    assert.deepEqual(await readAdmissionGate(repository, runner), before);
    const enforcement = await kubectl(cluster, [
      "get",
      admissionGateResource,
      admissionGateName,
      "--output",
      "jsonpath={.spec.enforcementAction}",
    ]);
    process.stderr.write(
      `platform gate enforcementAction is ${enforcement.output}; promotion to deny is a separate change (ADR 0067)\n`,
    );
  },
);
