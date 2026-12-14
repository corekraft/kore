import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

const everyOverlay = ["local", "vps", "managed-example", "nonprod", "prod"];
const mirrorValuesOn = { features: { "overlay-mirror-values": true } };
const mirrorFlagsOff = {
  features: {
    "overlay-mirror-values": false,
    "postgresql-image-mirror": false,
  },
};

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

test("the nonprod overlay declares the acme-dns01 and acme-issuers flags on", async () => {
  const { environment } = await loadRepository("nonprod");
  for (const flag of ["acme-dns01", "acme-issuers"]) {
    assert.equal(
      environment.features?.[flag],
      true,
      `nonprod ${flag}`,
    );
  }
});

test("the prod overlay declares the acme-dns01 and acme-issuers flags off", async () => {
  const { environment } = await loadRepository("prod");
  for (const flag of ["acme-dns01", "acme-issuers"]) {
    assert.equal(
      environment.features?.[flag],
      false,
      `prod ${flag}`,
    );
  }
});

test("the nonprod overlay holds its real platform domains and the production external gateway issuer, since overlay-real-domain is on", async () => {
  const { environment } = await loadRepository("nonprod");
  assert.deepEqual(environment.platform, {
    domain: "nonprod.corekraft.ca",
    internalDomain: "internal.nonprod.corekraft.ca",
    organizationId: "platform",
  });
  assert.deepEqual(environment.gateways?.external, {
    namespace: "kore-system",
    name: "kore-gateway-external",
    port: 443,
    issuer: "letsencrypt-production",
  });
});

test("the prod overlay keeps its real platform domains while overlay-real-domain-prod is on", async () => {
  const { environment } = await loadRepository("prod", undefined, {
    features: { "overlay-real-domain-prod": true },
  });
  assert.deepEqual(environment.platform, {
    domain: "corekraft.ca",
    internalDomain: "internal.corekraft.ca",
    organizationId: "platform",
  });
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

test("the nonprod overlay declares the external gateway flags on", async () => {
  const declared = [
    "external-gateway-static-listener",
    "external-gateway",
    "keycloak-public-route",
  ];
  const { environment } = await loadRepository("nonprod");
  for (const flag of declared) {
    assert.equal(
      environment.features?.[flag],
      true,
      `nonprod ${flag}`,
    );
  }
});

test("the prod overlay declares the external gateway flags off", async () => {
  const declared = [
    "external-gateway-static-listener",
    "external-gateway",
    "keycloak-public-route",
  ];
  const { environment } = await loadRepository("prod");
  for (const flag of declared) {
    assert.equal(
      environment.features?.[flag],
      false,
      `prod ${flag}`,
    );
  }
});

test("the nonprod and prod overlays declare the sign-in, shared gateway, cluster IP and DNS flags, each with a value", async () => {
  const declared = [
    "golden-path-signin",
    "platform-shared-gateway",
    "gateway-cluster-ip",
    "platform-dns-fixed-service",
  ];
  for (const name of ["nonprod", "prod"]) {
    const { environment } = await loadRepository(name);
    for (const flag of declared) {
      assert.equal(
        typeof environment.features?.[flag],
        "boolean",
        `${name} ${flag}`,
      );
    }
  }
});

test("the nonprod and prod overlays point kore-platform-config at their own platform-config values file", async () => {
  for (const name of ["nonprod", "prod"]) {
    const { environment } = await loadRepository(
      name,
      undefined,
      mirrorValuesOn,
    );
    assert.deepEqual(environment.componentValues?.["kore-platform-config"], [
      `infra/environments/${name}/values/platform-config.yaml`,
    ]);
  }
});

test("with overlay-mirror-values and postgresql-image-mirror off, the nonprod and prod overlays drop kore-platform-config and kore-local-tls, so flag-off is no behaviour change", async () => {
  for (const name of ["nonprod", "prod"]) {
    const { environment } = await loadRepository(
      name,
      undefined,
      mirrorFlagsOff,
    );
    assert.equal(
      environment.componentValues?.["kore-platform-config"],
      undefined,
    );
    assert.equal(environment.componentValues?.["kore-local-tls"], undefined);
  }
});

test("the prod overlay points kore-local-tls at a values file that sets the production ACME issuer", async () => {
  const { environment, root } = await loadRepository(
    "prod",
    undefined,
    mirrorValuesOn,
  );
  assert.deepEqual(environment.componentValues?.["kore-local-tls"], [
    "infra/environments/prod/values/kore-local-tls.yaml",
  ]);
  const values: unknown = JSON.parse(
    await readFile(
      join(root, "infra/environments/prod/values/kore-local-tls.yaml"),
      "utf8",
    ),
  );
  assert.deepEqual(values, {
    acmeDns01: { certificateIssuer: "letsencrypt-production" },
  });
});

test("the nonprod overlay holds the kore-local-tls values file while overlay-real-domain is off, so the release renders with no values file", async () => {
  const { environment } = await loadRepository("nonprod");
  assert.equal(environment.componentValues?.["kore-local-tls"], undefined);
});

test("the nonprod kore-local-tls values file sets the production ACME issuer, and the overlay names it while overlay-real-domain is on", async () => {
  const { environment, root } = await loadRepository("nonprod", undefined, {
    features: { "overlay-real-domain": true },
  });
  assert.deepEqual(environment.componentValues?.["kore-local-tls"], [
    "infra/environments/nonprod/values/kore-local-tls.yaml",
  ]);
  const values: unknown = JSON.parse(
    await readFile(
      join(root, "infra/environments/nonprod/values/kore-local-tls.yaml"),
      "utf8",
    ),
  );
  assert.deepEqual(values, {
    acmeDns01: { certificateIssuer: "letsencrypt-production" },
  });
});

test("the nonprod overlay declares the app-delivery flag on", async () => {
  const { environment } = await loadRepository("nonprod");
  assert.equal(environment.features?.["app-delivery"], true, "nonprod");
});

test("the prod overlay declares the app-delivery flag off", async () => {
  const { environment } = await loadRepository("prod");
  assert.equal(environment.features?.["app-delivery"], false, "prod");
});

test("the nonprod and prod platform-config values carry the external gateway NodePort and HTTPS node port and no issuer of their own", async () => {
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name);
    const path = join(
      repository.root,
      `infra/environments/${name}/values/platform-config.yaml`,
    );
    const values: unknown = JSON.parse(await readFile(path, "utf8"));
    assert.ok(
      typeof values === "object" &&
        values !== null &&
        "externalGateway" in values,
      `${name} platform-config values declare no externalGateway`,
    );
    assert.deepEqual(values.externalGateway, {
      service: { nodePort: 30080, httpsNodePort: 30444 },
    });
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
const middleAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@dd2330f6291334ae196c47bc44d06eaca5ce8bb8";
const currentAppSubject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@230ed42ce8b417f70d8d05d2c4c294bf8e070ffd";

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

test("the nonprod and prod overlays read their own image-policy values, a copy of the vps trust plus the three app subjects", async () => {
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
      [previousAppSubject, middleAppSubject, currentAppSubject],
      name,
    );
  }
});
