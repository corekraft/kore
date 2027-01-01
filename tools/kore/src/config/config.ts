import { dirname, isAbsolute, join, resolve } from "node:path";
import { exists } from "./files.js";
import {
  loadApplicationImages,
  gateOverlayMirrorValues,
  gateOverlayRealDomain,
  loadBackupFacts,
  loadFlagManifest,
  loadImageTrustValues,
  loadJSON,
  loadK3sHostPin,
  loadOpenBaoSealKeyId,
  loadRegistryComponentValues,
  loadSandboxEgressHosts,
  loadSandboxGrants,
  loadSopsRecipients,
  loadSuborgNames,
  withBackstageAfterConfig,
  withOpenbaoListenerAfterConfig,
} from "./overlay-files.js";
import {
  loadForeignNames,
  loadServiceRecords,
} from "./service-registrations.js";
import { validateRepository } from "./validate.js";
export { fixedSystemNamespaces } from "./system-namespaces.js";
import { ExemptionCheck } from "./exemption-check.js";
import { FileExemptionSource } from "./exemption-source.js";
import type {
  Catalog,
  Component,
  Environment,
  ReadinessManifest,
  Repository,
  SeedManifest,
  ApprovedImageManifest,
  Versions,
} from "./types.js";

export type {
  ApprovedImage,
  ApprovedImageManifest,
  BackupDatabaseTarget,
  BackupFacts,
  Catalog,
  Component,
  ComponentKind,
  Environment,
  FlagEntry,
  FlagKind,
  FlagManifest,
  K3dCluster,
  Phase,
  ProbePatch,
  ReadinessCapability,
  ReadinessManifest,
  ReadinessRequirement,
  Repository,
  Seed,
  SeedEvidence,
  SeedManifest,
  Versions,
} from "./types.js";
export type { SandboxGrant } from "./sandbox-grant.js";
export { orderedComponents } from "./order.js";
export { exemptionCheckMode, validateRepository } from "./validate.js";

export async function findRoot(start = process.cwd()): Promise<string> {
  if (process.env.KORE_ROOT) {
    return resolve(process.env.KORE_ROOT);
  }
  let candidate = resolve(start);
  while (true) {
    if (await exists(join(candidate, "infra/catalog/components.yaml"))) {
      return candidate;
    }
    const parent = dirname(candidate);
    if (parent === candidate) {
      throw new Error(
        "not inside a Kore repository (set KORE_ROOT to override)",
      );
    }
    candidate = parent;
  }
}

export interface RepositoryOptions {
  readonly features?: Readonly<Record<string, boolean>>;
}

function withFeatures(
  environment: Environment,
  features: RepositoryOptions["features"],
): Environment {
  return features === undefined
    ? environment
    : { ...environment, features: { ...environment.features, ...features } };
}

export async function loadRepository(
  environmentName = "local",
  start?: string,
  options: RepositoryOptions = {},
): Promise<Repository> {
  const root = await findRoot(start);
  const [versions, seeds, readiness, approved, catalog, flags, environment] =
    await Promise.all([
      loadJSON<Versions>(join(root, "infra/catalog/versions.yaml")),
      loadJSON<SeedManifest>(join(root, "infra/catalog/seeds.yaml")),
      loadJSON<ReadinessManifest>(join(root, "infra/catalog/readiness.yaml")),
      loadJSON<ApprovedImageManifest>(
        join(root, "infra/catalog/approved-images.yaml"),
      ),
      loadJSON<Catalog>(join(root, "infra/catalog/components.yaml")),
      loadFlagManifest(root),
      loadJSON<Environment>(
        join(root, "infra/environments", environmentName, "environment.yaml"),
      ).then((overlay) =>
        gateOverlayRealDomain(
          gateOverlayMirrorValues(withFeatures(overlay, options.features)),
        ),
      ),
    ]);
  const imageTrustValues = await loadImageTrustValues(root, environment);
  const applicationImages = await loadApplicationImages(root, environment);
  const serviceRecords = await loadServiceRecords(root, environmentName);
  const repository = {
    root,
    versions,
    seeds,
    readiness,
    approved,
    catalog: withOpenbaoListenerAfterConfig(
      withBackstageAfterConfig(catalog, environment),
      environment,
    ),
    flags,
    environment,
    imageTrustValues,
    k3sHostPin: await loadK3sHostPin(root, environment.name),
    registryComponentValues: await loadRegistryComponentValues(
      root,
      environment,
    ),
    serviceRecords,
    foreignNames: await loadForeignNames(root, environment),
    backupFacts: await loadBackupFacts(root, environment),
    openbaoSealKeyId: await loadOpenBaoSealKeyId(
      root,
      environment,
      catalog.components.find(({ name }) => name === "openbao"),
    ),
    sopsRecipients: await loadSopsRecipients(root, environmentName),
    sandboxEgressHosts: await loadSandboxEgressHosts(root, environment),
    sandboxGrants: await loadSandboxGrants(root, environment, flags),
    suborgs: await loadSuborgNames(
      root,
      environment,
      catalog.components.map((component) => component.namespace),
    ),
    ...(applicationImages === undefined ? {} : { applicationImages }),
  };
  const exemptions = new ExemptionCheck(new FileExemptionSource(root));
  const warnings = await validateRepository(repository, [], (repo) =>
    exemptions.findings(repo.catalog.components ?? []),
  );
  return { ...repository, warnings };
}

export function componentVersion(
  repository: Repository,
  component: Component,
): string | undefined {
  if (component.version === "local") {
    return undefined;
  }
  return repository.versions.components[component.version]?.replace(/^v/, "");
}

export function expandVersions(repository: Repository, value: string): string {
  return Object.entries(repository.versions.components).reduce(
    (result, [key, version]) =>
      result.replaceAll(`\${${key}}`, version.replace(/^v/, "")),
    value,
  );
}

export function absolute(repository: Repository, path: string): string {
  return isAbsolute(path) ? path : join(repository.root, path);
}
