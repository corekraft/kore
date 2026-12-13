import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import {
  flagsOn,
  flagsOnByEnvironment,
  overlaysWithFlagsOn,
} from "./flags-on-by-environment-support.js";

const everyOverlay = ["local", "vps", "managed-example", "nonprod", "prod"];

function isProduction(environment: object): boolean {
  return "production" in environment && environment.production === true;
}

test("the nonprod overlay passes the repository validation", async () => {
  await assert.doesNotReject(loadRepository("nonprod"));
});

test("the prod overlay passes the repository validation", async () => {
  await assert.doesNotReject(loadRepository("prod"));
});

test("the nonprod overlay is the kore-nonprod VM with one node, 12 vCPU, 24 GiB and 60 GiB, and is not production", async () => {
  const { environment } = await loadRepository("nonprod");
  assert.equal(environment.kubeContext, "kore-nonprod");
  assert.equal(environment.nodeCount, 1);
  assert.equal(environment.cluster?.cpus, 12);
  assert.equal(environment.cluster?.memoryMB, 24576);
  assert.equal(environment.cluster?.diskSize, "60g");
  assert.equal(isProduction(environment), false);
});

test("the prod overlay is the kore-prod VM with one node, 12 vCPU, 32 GiB and 100 GiB, and is production", async () => {
  const { environment } = await loadRepository("prod");
  assert.equal(environment.kubeContext, "kore-prod");
  assert.equal(environment.nodeCount, 1);
  assert.equal(environment.cluster?.cpus, 12);
  assert.equal(environment.cluster?.memoryMB, 32768);
  assert.equal(environment.cluster?.diskSize, "100g");
  assert.equal(isProduction(environment), true);
});

test("every feature flag of the nonprod and prod overlays is on only where flagsOnByEnvironment lists it", async () => {
  for (const name of overlaysWithFlagsOn) {
    const { environment } = await loadRepository(name);
    const expected = [...flagsOnByEnvironment[name]].sort();
    assert.deepEqual(
      flagsOn(environment.features),
      expected,
      `${name} must turn on exactly the flags flagsOnByEnvironment lists: ${expected.join(", ")}`,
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
      assert.equal(
        environment.features?.[flag],
        flagsOnByEnvironment[name].includes(flag),
        `${name} ${flag}`,
      );
    }
  }
});

test("the nonprod and prod overlays declare the acme-dns01 and acme-issuers flags, each one off", async () => {
  for (const name of ["nonprod", "prod"]) {
    const { environment } = await loadRepository(name);
    for (const flag of ["acme-dns01", "acme-issuers"]) {
      assert.equal(environment.features?.[flag], false, `${name} ${flag}`);
    }
  }
});

test("the nonprod and prod overlays hold a placeholder platform name and no external gateway", async () => {
  for (const name of ["nonprod", "prod"]) {
    const { environment } = await loadRepository(name);
    assert.deepEqual(environment.platform, {
      domain: "kore.internal",
      organizationId: "platform",
    });
    assert.equal(environment.gateways?.external, undefined, name);
  }
});

test("each kube context is unique among every overlay, so no two overlays point at one cluster", async () => {
  const contexts = await Promise.all(
    everyOverlay.map(async (name) => {
      const { environment } = await loadRepository(name);
      return environment.kubeContext;
    }),
  );
  assert.equal(
    new Set(contexts).size,
    everyOverlay.length,
    contexts.join(", "),
  );
});

test("the vps overlay still targets kore-vps as a production environment", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.kubeContext, "kore-vps");
  assert.equal(isProduction(environment), true);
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

test("the nonprod and prod overlays declare the k3s host flag off, so their k3s CRD groups stay provider-owned", async () => {
  for (const name of ["nonprod", "prod"]) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.["k3s-kubelet-reserves"], false, name);
    assert.ok(environment.providerOwnedCRDGroups?.["k3s.cattle.io"], name);
  }
});

const previousAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@5bc4b7124cb2be0ab3e4c500dca089fe8756cd51";
const currentAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@dd2330f6291334ae196c47bc44d06eaca5ce8bb8";

function withoutAppSubjects(
  values: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  const trust = values?.["trust"];
  if (values === undefined || typeof trust !== "object" || trust === null) {
    return values;
  }
  return {
    ...values,
    trust: Object.fromEntries(
      Object.entries(trust).filter(([key]) => key !== "appSubjects"),
    ),
  };
}

function appSubjectsOf(values: Record<string, unknown> | undefined): unknown {
  const trust = values?.["trust"];
  return typeof trust === "object" && trust !== null && "appSubjects" in trust
    ? trust.appSubjects
    : undefined;
}

test("the nonprod and prod overlays read their own image-policy values, a copy of the vps trust plus both app subjects", async () => {
  const vps = await loadRepository("vps");
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name);
    const paths =
      repository.environment.componentValues?.["kore-image-policy"] ?? [];
    assert.deepEqual(paths, [
      `infra/environments/${name}/values/image-policy.yaml`,
    ]);
    assert.deepEqual(
      withoutAppSubjects(repository.imageTrustValues),
      withoutAppSubjects(vps.imageTrustValues),
      name,
    );
    assert.deepEqual(
      appSubjectsOf(repository.imageTrustValues),
      [previousAppSubject, currentAppSubject],
      name,
    );
  }
});
