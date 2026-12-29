import { loadManagedLocal } from "../testing/index.js";
import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, validateRepository } from "./config.js";
import { managedCluster } from "./managed-cluster.js";
import { registryPlan } from "./registry-address.js";
import type { Repository } from "./types.js";

const loaded = new Map<string, ReturnType<typeof loadRepository>>();
function repositoryNamed(name: string): ReturnType<typeof loadRepository> {
  let repository = loaded.get(name);
  if (repository === undefined) {
    repository = loadRepository(name);
    loaded.set(name, repository);
  }
  return repository;
}
let managedBase: ReturnType<typeof loadManagedLocal> | undefined;
const managedLocal = () => (managedBase ??= loadManagedLocal());

async function withAddress(name: string, address: string): Promise<Repository> {
  const base = await repositoryNamed(name);
  return {
    ...base,
    environment: { ...base.environment, registry: { address } },
  };
}

test("local declares one registry address and derives the Service pin from it", async () => {
  const repository = await repositoryNamed("local");
  assert.equal(repository.environment.registry.address, "10.96.0.50:5000");
  assert.deepEqual(registryPlan(repository.environment), {
    address: "10.96.0.50:5000",
    host: "10.96.0.50",
    port: "5000",
    clusterIP: "10.96.0.50",
  });
});

test("a hostname address derives no Service pin", async () => {
  const repository = await repositoryNamed("managed-example");
  const plan = registryPlan(repository.environment);
  assert.equal(plan.address, "registry.example.internal");
  assert.equal(plan.clusterIP, undefined);
});

test("an address outside the service range is rejected with the fix", async () => {
  const managed = await managedLocal();
  await assert.rejects(
    validateRepository({
      ...managed,
      environment: {
        ...managed.environment,
        registry: { address: "10.200.0.50:5000" },
      },
    }),
    /registry\.address 10\.200\.0\.50:5000.*outside cluster\.serviceCidr 10\.96\.0\.0\/12/s,
  );
  await assert.rejects(
    validateRepository(await withAddress("local", "10.200.0.50:5000")),
    /registry\.address 10\.200\.0\.50:5000.*outside k3d\.serviceCidr 10\.96\.0\.0\/12/s,
  );
});

test("a malformed address is rejected", async () => {
  for (const address of ["", "http://10.96.0.50:5000", "host/path", "a b"]) {
    await assert.rejects(
      validateRepository(await withAddress("local", address)),
      /registry\.address must be host\[:port\]/,
    );
  }
});

test("an in-cluster IP address needs a declared service range", async () => {
  const base = await managedLocal();
  const { serviceCidr: _drop, ...cluster } = managedCluster(base.environment);
  await assert.rejects(
    validateRepository({
      ...base,
      environment: { ...base.environment, cluster },
    }),
    /set cluster\.serviceCidr/,
  );
});

test("a hostname address needs no service range", async () => {
  await validateRepository(
    await withAddress("managed-example", "registry.other.internal:5000"),
  );
});

test("values files that hardcode the registry are rejected", async () => {
  const base = await managedLocal();
  for (const [component, values, pattern] of [
    [
      "oci-registry",
      { service: { clusterIP: "10.96.0.50" } },
      /service\.clusterIP/,
    ],
    ["oci-registry", { service: { port: 5000 } }, /service\.port/],
    [
      "kore-image-policy",
      { trust: { images: ["10.96.0.50:5000/**"] } },
      /trust\.images/,
    ],
  ] as const) {
    await assert.rejects(
      validateRepository({
        ...base,
        registryComponentValues: { [component]: values },
      } as Repository),
      pattern,
    );
  }
});
