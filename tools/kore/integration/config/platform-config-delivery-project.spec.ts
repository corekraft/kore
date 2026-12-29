import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import {
  admitted,
  appProject,
  argocdOwned,
  composed,
  renderDelivery,
  withBackedUpDatabase,
  withFlags,
} from "../platform-config-delivery-project-support.js";
import {
  namespacedKinds,
  renderedResources,
  type Resource,
} from "../platform-config-delivery-resources-support.js";

const group = (resource: Pick<Resource, "group" | "kind">) =>
  `${resource.group}/${resource.kind}`;

function withHook(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "backup-request-hook": on,
      },
    },
  };
}

async function renderedClusterKinds(repository: Repository): Promise<string[]> {
  const kinds = new Set<string>();
  for (const name of argocdOwned(repository)) {
    for (const resource of await renderedResources(repository, name)) {
      if (!namespacedKinds.has(group(resource))) {
        kinds.add(group(resource));
      }
    }
  }
  return [...kinds].sort();
}

for (const on of [true, false]) {
  test(`the AppProject admits every cluster-scoped kind and namespace the argocd-owned components render with ${on ? "every flag on except backup-request-hook and openbao-snapshots" : "every flag off"}, and with a backed-up database as well`, async () => {
    const flagged = withHook(await withFlags(on), false);
    const repository = await composed(
      on ? withBackedUpDatabase(flagged) : flagged,
    );
    const { docs } = await renderDelivery(
      on ? withBackedUpDatabase(flagged) : flagged,
    );
    const { whitelist, clusterKinds, destinations } = admitted(
      appProject(docs),
    );
    assert.doesNotMatch(whitelist, /kind: "?\*"?/);
    assert.doesNotMatch(whitelist, /group: "?\*"?/);
    const unadmitted: string[] = [];
    for (const name of argocdOwned(repository)) {
      const component = repository.catalog.components.find(
        (c) => c.name === name,
      )!;
      const resources = await renderedResources(repository, name);
      assert.ok(resources.length > 0, `${name} renders something`);
      for (const resource of resources) {
        if (!namespacedKinds.has(group(resource))) {
          if (!clusterKinds.includes(group(resource))) {
            unadmitted.push(
              `${name}: ${group(resource)} is not in clusterResourceWhitelist`,
            );
          }
          continue;
        }
        const space = resource.namespace ?? component.namespace;
        if (!destinations.includes(space)) {
          unadmitted.push(
            `${name}: ${group(resource)} in namespace ${space} is not a destination`,
          );
        }
      }
    }
    assert.deepEqual(unadmitted, []);
  }, 120_000);
}

test("the AppProject admits the CustomResourceDefinition kind only while database-backups is on, so the BackupRequest CRD syncs only behind that flag", async () => {
  const kind = "apiextensions.k8s.io/CustomResourceDefinition";
  const flagged = await withFlags(true);
  const off: typeof flagged = {
    ...flagged,
    environment: {
      ...flagged.environment,
      features: { ...flagged.environment.features, "database-backups": false },
    },
  };
  const { docs: on } = await renderDelivery(flagged);
  assert.ok(admitted(appProject(on)).clusterKinds.includes(kind));
  const { docs: unflagged } = await renderDelivery(off);
  assert.ok(!admitted(appProject(unflagged)).clusterKinds.includes(kind));
}, 120_000);

test("with every flag on except openbao-snapshots, the hostname-ownership constraint kind is an argocd-owned render the AppProject admits", async () => {
  const repository = await composed(await withFlags(true));
  const resources = await renderedResources(
    repository,
    "kore-hostname-ownership",
  );
  assert.deepEqual(resources.map(group), [
    "constraints.gatekeeper.sh/KoreHostnameOwnership",
  ]);
  const { docs } = await renderDelivery(await withFlags(true));
  assert.ok(
    admitted(appProject(docs)).clusterKinds.includes(
      "constraints.gatekeeper.sh/KoreHostnameOwnership",
    ),
  );
}, 120_000);

test("with every flag on except openbao-snapshots, the listener-set hostname constraint kind is an argocd-owned render the AppProject admits", async () => {
  const repository = await composed(await withFlags(true));
  const resources = await renderedResources(
    repository,
    "kore-hostname-ownership-listener-sets",
  );
  assert.deepEqual(resources.map(group), [
    "constraints.gatekeeper.sh/KoreListenerSetHostnameOwnership",
  ]);
  const { docs } = await renderDelivery(await withFlags(true));
  assert.ok(
    admitted(appProject(docs)).clusterKinds.includes(
      "constraints.gatekeeper.sh/KoreListenerSetHostnameOwnership",
    ),
  );
}, 120_000);

test("the AppProject whitelists exactly the cluster-scoped kinds the argocd-owned components render with every flag on except backup-request-hook and openbao-snapshots, with no wildcard", async () => {
  const flagged = withHook(await withFlags(true), false);
  const repository = await composed(flagged);
  const { docs } = await renderDelivery(flagged);
  assert.deepEqual(
    [...admitted(appProject(docs)).clusterKinds].sort(),
    await renderedClusterKinds(repository),
  );
}, 120_000);

async function withSyncWindow(on: boolean): Promise<Repository> {
  const base = await loadRepository("local");
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, "platform-sync-window": on },
    },
  };
}

test("with platform-sync-window on and a maintenance hold, the AppProject denies every sync in it, manual ones too, and changes nothing else", async () => {
  const off = appProject(
    (await renderDelivery(await withSyncWindow(false))).docs,
  );
  const held = appProject(
    (
      await renderDelivery(await withSyncWindow(true), [
        "--set",
        "maintenanceHold=true",
      ])
    ).docs,
  );
  assert.equal(
    held,
    `${off.trimEnd()}
  syncWindows:
    - kind: deny
      schedule: "* * * * *"
      duration: 24h
      applications:
        - "*"
`,
  );
}, 120_000);

test("with platform-sync-window on and no maintenance hold, the AppProject is the one the flag-off render gives", async () => {
  const off = appProject(
    (await renderDelivery(await withSyncWindow(false))).docs,
  );
  const on = appProject(
    (await renderDelivery(await withSyncWindow(true))).docs,
  );
  assert.equal(on, off);
}, 120_000);

test("a maintenance hold with platform-sync-window off renders no sync window, so the flag gates the deny window", async () => {
  const off = appProject(
    (await renderDelivery(await withSyncWindow(false))).docs,
  );
  const held = appProject(
    (
      await renderDelivery(await withSyncWindow(false), [
        "--set",
        "maintenanceHold=true",
      ])
    ).docs,
  );
  assert.equal(held, off);
}, 120_000);

test("with database-backups on and a backed-up database, the AppProject's destinations admit kore-backup and the claim namespace by name, never a wildcard", async () => {
  const { docs } = await renderDelivery(
    withBackedUpDatabase(await withFlags(true)),
  );
  const { destinations } = admitted(appProject(docs));
  assert.ok(destinations.includes("kore-backup"));
  assert.ok(destinations.includes("sample-app--local"));
  assert.deepEqual(
    destinations.filter((space) => space.includes("*")),
    [],
  );
}, 120_000);

test("with database-backups off, the backed-up databases add no destination and the AppProject is the one the facts-free render gives", async () => {
  const off = await withFlags(false);
  const { docs } = await renderDelivery(withBackedUpDatabase(off));
  const { destinations } = admitted(appProject(docs));
  assert.ok(!destinations.includes("kore-backup"));
  assert.ok(!destinations.includes("sample-app--local"));
  const plain = await renderDelivery(off);
  assert.equal(appProject(docs), appProject(plain.docs));
}, 120_000);

test("the AppProject admits the external gateway admission constraint kind only while external-gateway-suborg-routes is on", async () => {
  const kind = "constraints.gatekeeper.sh/KoreExternalGatewayAdmission";
  const { docs: off } = await renderDelivery(await withFlags(false));
  assert.ok(!admitted(appProject(off)).clusterKinds.includes(kind));
  const { docs: on } = await renderDelivery(await withFlags(true));
  assert.ok(admitted(appProject(on)).clusterKinds.includes(kind));
}, 120_000);

test("the AppProject admits the CA's ClusterIssuer kind and the cert-manager namespace only with in-cluster-ca on", async () => {
  for (const on of [true, false]) {
    const repository = await withFlags(true);
    const flagged: typeof repository = {
      ...repository,
      environment: {
        ...repository.environment,
        features: { ...repository.environment.features, "in-cluster-ca": on },
      },
    };
    const { docs } = await renderDelivery(flagged);
    const { clusterKinds, destinations } = admitted(appProject(docs));
    assert.equal(clusterKinds.includes("cert-manager.io/ClusterIssuer"), on);
    assert.equal(destinations.includes("cert-manager"), on);
  }
}, 120_000);

async function withSealedSecretDelivery(on: boolean): Promise<Repository> {
  const repository = await withFlags(true);
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "sealed-secret-delivery": on,
      },
    },
  };
}

test("with sealed-secret-delivery on, the AppProject's destinations gain exactly the listed namespaces by name, and no wildcard", async () => {
  const off = admitted(
    appProject(
      (await renderDelivery(await withSealedSecretDelivery(false))).docs,
    ),
  ).destinations;
  const on = admitted(
    appProject(
      (await renderDelivery(await withSealedSecretDelivery(true))).docs,
    ),
  ).destinations;
  assert.deepEqual(
    [...on].sort(),
    [...new Set([...off, "cert-manager", "kore-backup"])].sort(),
  );
  assert.deepEqual(
    on.filter((space) => space.includes("*")),
    [],
  );
}, 120_000);

test("with sealed-secret-delivery on, the AppProject whitelists no cluster-scoped kind, so SealedSecret is admitted only as a namespaced kind in the listed namespaces", async () => {
  const off = admitted(
    appProject(
      (await renderDelivery(await withSealedSecretDelivery(false))).docs,
    ),
  ).clusterKinds;
  const on = admitted(
    appProject(
      (await renderDelivery(await withSealedSecretDelivery(true))).docs,
    ),
  ).clusterKinds;
  assert.deepEqual(on, off);
  assert.ok(!on.includes("bitnami.com/SealedSecret"));
}, 120_000);
