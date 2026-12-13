import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

const mirrorValuesOn = { features: { "overlay-mirror-values": true } };

async function overlayValues(
  name: string,
  component: string,
): Promise<Record<string, unknown>> {
  const repository = await loadRepository(name, undefined, mirrorValuesOn);
  const merged: Record<string, unknown> = {};
  for (const path of repository.environment.componentValues?.[component] ??
    []) {
    Object.assign(
      merged,
      JSON.parse(await readFile(join(repository.root, path), "utf8")),
    );
  }
  return merged;
}

for (const name of ["nonprod", "prod"]) {
  test(`the ${name} overlay gives istio-cni the k3s CNI directories`, async () => {
    const values = await overlayValues(name, "istio-cni");
    assert.equal(values.cniConfDir, "/var/lib/rancher/k3s/agent/etc/cni/net.d");
    assert.equal(values.cniBinDir, "/var/lib/rancher/k3s/data/cni");
  });

  test(`the ${name} overlay names its own environment for kore-platform-config`, async () => {
    const values = await overlayValues(name, "kore-platform-config");
    assert.equal(values.environment, name);
  });

  test(`the ${name} overlay lets the policy-controller webhook trust the registry CA`, async () => {
    const values = await overlayValues(name, "policy-controller");
    assert.deepEqual(
      (values.webhook as { registryCaBundle?: unknown }).registryCaBundle,
      { name: "kore-registry-ca", key: "ca.crt" },
    );
  });

  test(`the ${name} overlay turns off the policy-controller webhook disruption budget, since its one node cannot drain it`, async () => {
    const values = await overlayValues(name, "policy-controller");
    assert.deepEqual(
      (values.webhook as { podDisruptionBudget?: unknown }).podDisruptionBudget,
      { enabled: false },
    );
  });
}
