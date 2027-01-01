import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  loadOpenBaoSealKeyId,
  type Repository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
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
