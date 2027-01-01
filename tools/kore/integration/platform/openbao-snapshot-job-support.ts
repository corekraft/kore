import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  findRoot,
  loadOpenBaoSealKeyId,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  throwawayRecipients,
  vpsRepository,
  withBackupImage,
} from "../contracts/secrets/backup-copy-support.js";

export const snapshotTemplate = "templates/openbao-snapshot-job.yaml";
export const dailyTemplate = "templates/backup-job.yaml";
export const jobNamespace = "kore-backup";
export const jobName = "kore-backup-openbao-snapshot";
export const egress = [
  "--set-json",
  'backupJobs.openbaoSnapshotEgress=[{"cidr":"192.0.2.0/24","port":443}]',
];

export interface Document {
  kind: string;
  metadata: { name: string; namespace?: string };
  roleRef?: unknown;
  subjects?: { kind: string; name: string; namespace: string }[];
  spec?: Record<string, unknown> & {
    jobTemplate?: {
      spec: {
        activeDeadlineSeconds?: number;
        template: { spec: Container };
      };
    };
  };
}

export interface Container {
  serviceAccountName?: string;
  containers?: {
    args: string[];
    volumeMounts?: unknown[];
    env: { name: string; value?: string }[];
  }[];
  initContainers?: unknown[];
  volumes?: unknown[];
}

export function renderTemplate(
  repository: Repository,
  template?: string,
  extra: string[] = [],
): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  const only = template === undefined ? [] : ["--show-only", template];
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...only,
      ...extra,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

export function documentsOf(text: string): Document[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Document => JSON.parse(line));
}

export async function flagOn(): Promise<Repository> {
  const repository = await vpsRepository(true, copyFacts);
  const environment = {
    ...repository.environment,
    features: {
      ...repository.environment.features,
      "openbao-snapshots": true,
    },
  };
  return {
    ...repository,
    environment,
    openbaoSealKeyId: await loadOpenBaoSealKeyId(
      repository.root,
      environment,
      repository.catalog.components.find(({ name }) => name === "openbao"),
    ),
  };
}

export async function snapshotJob(
  extra: string[] = egress,
): Promise<Container> {
  const [cronJob] = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, extra),
  ).filter((document) => document.kind === "CronJob");
  assert.ok(cronJob, "the render holds the snapshot CronJob");
  return cronJob.spec!.jobTemplate!.spec.template.spec;
}

export function argOf(job: Container, flag: string): string {
  const args = job.containers![0]!.args;
  return args[args.indexOf(flag) + 1]!;
}

export interface CredentialVariable {
  name: string;
  valueFrom?: { secretKeyRef: { name: string; key: string } };
}

export function awsVariablesOf(job: Container): CredentialVariable[] {
  const env = job.containers![0]!.env as CredentialVariable[];
  return env.filter((variable) => variable.name.startsWith("AWS_"));
}

interface Resources {
  requests: Record<string, string>;
  limits: Record<string, string>;
}

export function resourcesOfEachContainer(job: Container): Resources[] {
  const containers = [...job.containers!, ...(job.initContainers ?? [])];
  return containers.map(
    (container) => (container as unknown as { resources: Resources }).resources,
  );
}

export interface SnapshotEnvironment {
  name: string;
  requires: string[];
}

const snapshotFlag = "openbao-snapshots";
const backupFlag = "database-backups";
const sealKeyFlag = "openbao-restore-login";
const backupEndpointName = "KORE_BACKUP_ENDPOINT";
const backupEndpointForTest = "https://kore-backup.test.invalid";

export async function snapshotEnvironments(): Promise<SnapshotEnvironment[]> {
  const found: SnapshotEnvironment[] = [];
  for (const name of await environmentNames()) {
    const repository = await loadRepository(name);
    if (repository.environment.backup?.target === undefined) {
      continue;
    }
    const entry = repository.flags.flags.find(
      (flag) => flag.name === snapshotFlag,
    );
    if (entry === undefined || !(entry.applies ?? []).includes(name)) {
      continue;
    }
    const sealKeyEntry = repository.flags.flags.find(
      (flag) => flag.name === sealKeyFlag,
    );
    const sealKeyFlags =
      sealKeyEntry !== undefined && (sealKeyEntry.applies ?? []).includes(name)
        ? [sealKeyFlag]
        : [];
    found.push({
      name,
      requires: [...(entry.requires ?? []), ...sealKeyFlags],
    });
  }
  return found;
}

export async function snapshotOverlay(
  environment: SnapshotEnvironment,
  databaseBackups: boolean,
): Promise<Repository> {
  const features: Record<string, boolean> = { [snapshotFlag]: true };
  for (const required of environment.requires) {
    features[required] = true;
  }
  features[backupFlag] = databaseBackups;
  const loaded = await loadRepository(environment.name, undefined, {
    features,
  });
  if (!databaseBackups) {
    return loaded;
  }
  return {
    ...loaded,
    sopsRecipients: throwawayRecipients,
    approved: withBackupImage(loaded.approved),
  };
}

export async function snapshotJobOfOverlay(
  environment: SnapshotEnvironment,
): Promise<Container> {
  const repository = await snapshotOverlay(environment, true);
  const [cronJob] = documentsOf(
    renderTemplate(repository, snapshotTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  assert.ok(
    cronJob,
    `the real overlay of ${environment.name} with openbao-snapshots and database-backups on renders the snapshot CronJob`,
  );
  return cronJob.spec!.jobTemplate!.spec.template.spec;
}

export async function withBackupEndpoint<T>(
  body: () => Promise<T>,
): Promise<T> {
  const previous = process.env[backupEndpointName];
  process.env[backupEndpointName] = backupEndpointForTest;
  try {
    return await body();
  } finally {
    if (previous === undefined) {
      delete process.env[backupEndpointName];
    } else {
      process.env[backupEndpointName] = previous;
    }
  }
}

async function environmentNames(): Promise<string[]> {
  const environments = join(await findRoot(), "infra/environments");
  const names: string[] = [];
  for (const entry of await readdir(environments, { withFileTypes: true })) {
    if (
      entry.isDirectory() &&
      (await exists(join(environments, entry.name, "environment.yaml")))
    ) {
      names.push(entry.name);
    }
  }
  return names;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
