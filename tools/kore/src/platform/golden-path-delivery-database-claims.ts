import { join } from "node:path";
import {
  parseRecord,
  servicesDirectory,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { serviceRecordFilesAt } from "./golden-path-delivery-app-migrations.js";
import { git } from "./kore-repository.js";

type TemplateImages = Record<string, { image: string; digest: string }>;

export interface ServiceRecord {
  file: string;
  name: string;
  organization: string;
  gateway?: unknown;
  hostnames?: unknown;
  databases: unknown;
  migration: unknown;
}

function templateTruthy(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (value !== null && typeof value === "object") {
    return Object.keys(value).length > 0;
  }
  return Boolean(value);
}

function migrationCommand(record: ServiceRecord): unknown {
  const command = (record.migration as { command?: unknown } | null)?.command;
  return templateTruthy(command) ? command : undefined;
}

function claimedPrimaryArguments(
  repository: Repository,
  record: ServiceRecord,
): string[] {
  const golden = repository.goldenPathDelivery;
  if (!golden?.signin || !golden.bffSharedSession) {
    return [];
  }
  return [
    "--set-string",
    `ingress.host=${record.name}.${record.organization}.${golden.ingress.platformDomain}`,
    "--set-string",
    `ingress.gatewayClassName=${golden.ingress.gatewayClassName}`,
    "--set",
    "signin.enabled=true",
    "--set-string",
    `signin.issuerUri=${golden.signin.issuerUri}`,
    "--set",
    "bffSharedSession=true",
  ];
}

function migrationArguments(record: ServiceRecord, command: unknown): string[] {
  return [
    "--set-json",
    `migration=${JSON.stringify({
      enabled: true,
      command,
      connectionSecret: { name: `${record.name}-db-connection` },
      credentialSecret: { name: `${record.name}-db-app` },
    })}`,
    "--set-json",
    `features=${JSON.stringify({ "app-delivery": true, "database-backups": true })}`,
  ];
}

async function serviceRecord(
  repository: Repository,
  runner: Runner,
  revision: string,
  file: string,
): Promise<ServiceRecord> {
  const text = await git(repository, runner, ["show", `${revision}:${file}`]);
  const manifest = (await parseRecord(file, text)) as {
    metadata: { name: string };
    spec?: {
      organization?: unknown;
      gateway?: unknown;
      hostnames?: unknown;
      databases?: unknown;
      migration?: unknown;
    };
  } | null;
  if (manifest === null) {
    throw new Error(
      `${file} at ${revision} is empty, so it has no metadata or spec. Write its metadata and spec fields, then commit.`,
    );
  }
  const organization = manifest.spec?.organization;
  return {
    file,
    name: manifest.metadata.name,
    organization: typeof organization === "string" ? organization : "platform",
    gateway: manifest.spec?.gateway,
    hostnames: manifest.spec?.hostnames,
    databases: manifest.spec?.databases,
    migration: manifest.spec?.migration,
  };
}

async function specFiles(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<string[]> {
  const golden = repository.goldenPathDelivery;
  if (golden?.suborgTenancy) {
    const listing = await git(repository, runner, [
      "ls-tree",
      "--name-only",
      revision,
      "--",
      `${servicesDirectory(golden.environment)}/`,
    ]);
    return listing
      .split("\n")
      .filter(
        (file) => file.endsWith(".json") && !file.endsWith(".release.json"),
      );
  }
  return serviceRecordFilesAt(
    repository,
    runner,
    revision,
    repository.environment.name,
  );
}

export async function serviceRecords(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<ServiceRecord[]> {
  const records: ServiceRecord[] = [];
  for (const file of await specFiles(repository, runner, revision)) {
    records.push(await serviceRecord(repository, runner, revision, file));
  }
  return records;
}

export async function refuseUnacceptedDatabases(
  repository: Repository,
  runner: Runner,
  revision: string,
  images: TemplateImages,
  migrationHook = false,
): Promise<void> {
  const reference = (name: string) =>
    `${images[name]!.image}@${images[name]!.digest}`;
  const refused: string[] = [];
  for (const record of await serviceRecords(repository, runner, revision)) {
    const command = migrationHook ? migrationCommand(record) : undefined;
    if (
      migrationHook &&
      record.migration !== undefined &&
      command === undefined
    ) {
      refused.push(
        `${record.file}: spec.migration must be an object with a non-empty command, the migrate command the Job runs, for example ["node", "--experimental-strip-types", "src/migrate-main.ts"]; fix the record, commit and rerun, or remove spec.migration`,
      );
      continue;
    }
    const databases =
      record.databases === undefined || record.databases === null
        ? []
        : ["--set-json", `databases=${JSON.stringify(record.databases)}`];
    if (command === undefined && databases.length === 0) {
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
          ...claimedPrimaryArguments(repository, record),
          ...databases,
          ...(command === undefined ? [] : migrationArguments(record, command)),
        ],
        { capture: true },
      );
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      const stderr = error.result.stderr.trim();
      const backup = stderr.includes("migration.backup.command")
        ? " Delivery does not pass migration.backup.command yet, so remove spec.migration from the record, or keep one of golden-path-databases, app-delivery, database-backups or backup-request-hook off, until the backup command exists."
        : "";
      refused.push(
        `${record.file}: the workload chart does not accept the record's databases or migration, so the sync of ${record.name} would fail; fix the record, commit and rerun: ${stderr}${backup}`,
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
