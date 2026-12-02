import type {
  ApprovedImageManifest,
  Catalog,
  Component,
  Environment,
  Repository,
  Seed,
  SeedEvidence,
  SeedManifest,
  Versions,
} from "./types.js";

export function fakeComponent(fields: Partial<Component> = {}): Component {
  return {
    name: "kore-registry",
    phase: "core",
    kind: "helm",
    namespace: "kore-system",
    timeout: "5m",
    version: "istio",
    chart: "infra/charts/registry",
    readiness: [{ kind: "deployment", name: "registry" }],
    dependencies: [],
    ...fields,
  } as Component;
}

export function fakeEnvironment(
  fields: Partial<Environment> = {},
): Environment {
  return {
    name: "local",
    provider: "k3d",
    kubeContext: "k3d-kore-local",
    ...fields,
  } as Environment;
}

export function fakeVersions(
  components: Record<string, string> = {},
  images: Record<string, string> = {},
): Versions {
  return { tools: {}, kubernetes: "1.31.0", components, images };
}

export function malformed<T>(value: unknown): T {
  return value as T;
}

export function fakeEvidence(fields: Partial<SeedEvidence> = {}): SeedEvidence {
  return {
    method: "pulled and scanned",
    source: "upstream registry",
    checked: "2026-01-15",
    provenance: { signed: false },
    ...fields,
  } as SeedEvidence;
}

export function fakeSeed(fields: Partial<Seed> = {}): Seed {
  return {
    image: `docker.io/library/registry:2@sha256:${"a".repeat(64)}`,
    catalogImage: "registry",
    component: "kore-registry",
    reason: "bootstrap: the mirror cannot verify itself",
    evidence: fakeEvidence(),
    ...fields,
  } as Seed;
}

export function fakeCatalog(components: Component[] = []): Catalog {
  return { components } as Catalog;
}

export function fakeSeeds(seeds: unknown = []): SeedManifest {
  return { seeds } as SeedManifest;
}

export function fakeApproved(images: unknown = []): ApprovedImageManifest {
  return { images } as ApprovedImageManifest;
}

export function fakeRepository(fields: Partial<Repository> = {}): Repository {
  return {
    root: "/repo",
    versions: fakeVersions(),
    seeds: fakeSeeds(),
    readiness: { version: 1, requirements: [] },
    approved: fakeApproved(),
    catalog: fakeCatalog(),
    environment: fakeEnvironment(),
    flags: { flags: [] },
    ...fields,
  } as Repository;
}
