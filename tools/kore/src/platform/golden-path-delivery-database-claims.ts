import { join } from "node:path";
import {
  serviceRegistrationsDirectory,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { git } from "./kore-repository.js";

type TemplateImages = Record<string, { image: string; digest: string }>;

export interface ServiceRecord {
  file: string;
  name: string;
  databases: unknown;
  organization: string;
}

async function serviceRecord(
  repository: Repository,
  runner: Runner,
  revision: string,
  file: string,
): Promise<ServiceRecord> {
  const text = await git(repository, runner, ["show", `${revision}:${file}`]);
  let manifest: {
    metadata: { name: string };
    spec?: { databases?: unknown; organization?: unknown };
  };
  try {
    manifest = JSON.parse(text) as typeof manifest;
  } catch (error) {
    throw new Error(
      `${file} at ${revision}: registrations must use JSON-compatible YAML; fix it and commit: ${String(error)}`,
    );
  }
  const organization = manifest.spec?.organization;
  return {
    file,
    name: manifest.metadata.name,
    databases: manifest.spec?.databases,
    organization: typeof organization === "string" ? organization : "platform",
  };
}

export async function serviceRecords(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<ServiceRecord[]> {
  const listing = await git(repository, runner, [
    "ls-tree",
    "--name-only",
    revision,
    "--",
    `${serviceRegistrationsDirectory}/`,
  ]);
  const records: ServiceRecord[] = [];
  for (const file of listing.split("\n")) {
    if (file.endsWith(".yaml")) {
      records.push(await serviceRecord(repository, runner, revision, file));
    }
  }
  return records;
}

export async function refuseUnacceptedDatabases(
  repository: Repository,
  runner: Runner,
  revision: string,
  images: TemplateImages,
): Promise<void> {
  const reference = (name: string) =>
    `${images[name]!.image}@${images[name]!.digest}`;
  const refused: string[] = [];
  for (const record of await serviceRecords(repository, runner, revision)) {
    if (record.databases === undefined || record.databases === null) {
      continue;
    }
    try {
      await runner.run(
        "helm",
        [
          "template",
          "golden-path-workload",
          join(repository.root, "infra/charts/golden-path-workload"),
          "--set-string",
          `service=${record.name}`,
          "--set-string",
          `frontend.image=${reference("static-frontend")}`,
          "--set-string",
          `bff.image=${reference("kotlin-bff")}`,
          "--set-json",
          `databases=${JSON.stringify(record.databases)}`,
        ],
        { capture: true },
      );
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      refused.push(
        `${record.file}: the workload chart does not accept spec.databases, so the sync of ${record.name} would fail; fix the entries, commit and rerun: ${error.result.stderr.trim()}`,
      );
    }
  }
  if (refused.length > 0) {
    throw new Error(refused.join("\n"));
  }
}

export interface Claim {
  metadata: {
    name: string;
    namespace: string;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
  };
}

export async function claimsKeptThroughSync(
  repository: Repository,
  runner: Runner,
): Promise<Claim[]> {
  const context = repository.environment.kubeContext;
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        context,
        "get",
        "postgresqlinstances.platform.kore.dev",
        "--all-namespaces",
        "--output",
        "json",
      ],
      { capture: true },
    ));
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    if (error.result.stderr.includes("doesn't have a resource type")) {
      return [];
    }
    throw new Error(
      `could not read the PostgreSQL claims in ${context}, so kore cannot tell whether this delivery removes an applied primary database; check the cluster with kubectl --context ${context} get postgresqlinstances.platform.kore.dev --all-namespaces and rerun: ${error.result.stderr.trim()}`,
    );
  }
  return (JSON.parse(stdout) as { items: Claim[] }).items.filter(
    ({ metadata }) =>
      metadata.annotations?.["argocd.argoproj.io/sync-options"] ===
      "Prune=false,Delete=false",
  );
}

function lists(databases: unknown, name: string): boolean {
  return (
    Array.isArray(databases) &&
    databases.some((entry: { name?: unknown }) => entry.name === name)
  );
}

export async function refuseRemovedPrimaryDatabase(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  const golden = repository.goldenPathDelivery;
  if (
    component.name !== "kore-golden-path-delivery" ||
    !golden?.signin ||
    !golden.bffSharedSession
  ) {
    return;
  }
  const applied = await claimsKeptThroughSync(repository, runner);
  if (applied.length === 0) {
    return;
  }
  const removed: string[] = [];
  for (const record of await serviceRecords(
    repository,
    runner,
    golden.revision,
  )) {
    const primary = `${record.name}-db`;
    const namespaces = [`${record.name}--${golden.environment}`];
    if (record.organization !== "platform") {
      namespaces.push(record.organization);
    }
    const held = applied.find(
      ({ metadata }) =>
        metadata.name === primary && namespaces.includes(metadata.namespace),
    );
    const stillPassed =
      golden.serviceDatabases === true && lists(record.databases, primary);
    if (held !== undefined && !stillPassed) {
      removed.push(
        `${record.file}: the primary database ${primary} in ${held.metadata.namespace} is applied, and this delivery no longer passes it; with sign-in and the shared session on, the session claim would take its name with retention Delete and no sync annotation. Keep golden-path-databases on, keep the spec.databases entry named ${primary}, commit and rerun`,
      );
    }
  }
  if (removed.length > 0) {
    throw new Error(removed.join("\n"));
  }
}
