import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const snapshotTemplate = "templates/openbao-snapshot-job.yaml";
const dailyTemplate = "templates/backup-job.yaml";
const jobNamespace = "kore-backup";
const freshnessNamespace = "kore-backup-freshness";
const jobName = "kore-backup-openbao-snapshot";
const flagOffRenderSha256 =
  "b8e3d983653fc596727776bce91ad116f2ee89303d36d266ee4682d4c56eaa11";
const egress = [
  "--set-json",
  'backupJobs.openbaoSnapshotEgress=[{"cidr":"192.0.2.0/24","port":443}]',
  "--set-string",
  "backupJob.openbaoSealKeyId=kore-vps-static-seal-1",
];

interface Document {
  apiVersion: string;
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
    egress?: unknown[];
    podSelector?: unknown;
  };
}

interface Container {
  serviceAccountName?: string;
  containers?: {
    args: string[];
    env: { name: string; value?: string }[];
  }[];
  volumes?: unknown[];
  activeDeadlineSeconds?: number;
}

function renderTemplate(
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

function documentsOf(text: string): Document[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Document => JSON.parse(line));
}

async function flagOn(): Promise<Repository> {
  const repository = await vpsRepository(true, copyFacts);
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "openbao-snapshots": true,
      },
    },
  };
}

async function snapshotJob(extra: string[] = egress): Promise<Container> {
  const [cronJob] = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, extra),
  ).filter((document) => document.kind === "CronJob");
  assert.ok(cronJob, "the render holds the snapshot CronJob");
  return cronJob.spec!.jobTemplate!.spec.template.spec;
}

function envOf(job: Container): Record<string, string | undefined> {
  return Object.fromEntries(
    job.containers![0]!.env.map(({ name, value }) => [name, value]),
  );
}

function argOf(job: Container, flag: string): string {
  const args = job.containers![0]!.args;
  return args[args.indexOf(flag) + 1]!;
}

async function openbaoSealKeyId(): Promise<string> {
  const values = JSON.parse(
    await readFile(
      join(await findRoot(), "infra/environments/vps/values/openbao.yaml"),
      "utf8",
    ),
  ) as { server: { ha: { raft: { config: string } } } };
  const match = /seal "static" \{[^}]*current_key_id = "([^"]+)"/.exec(
    values.server.ha.raft.config,
  );
  assert.ok(match, "the vps OpenBao config names a current_key_id");
  return match[1]!;
}

test("with openbao-snapshots off, the whole chart renders the same bytes as before this change", async () => {
  const text = renderTemplate(await vpsRepository(true, copyFacts));
  expect(Buffer.byteLength(text)).toBe(15743);
  expect(createHash("sha256").update(text).digest("hex")).toBe(
    flagOffRenderSha256,
  );
});

test("with openbao-snapshots off, the chart names no snapshot job, ServiceAccount or network rule", async () => {
  const text = renderTemplate(await vpsRepository(true, copyFacts));
  expect(text).not.toContain(jobName);
});

test("the snapshot job is a CronJob named for its flag's cron job, in kore-backup", async () => {
  const documents = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, egress),
  );
  expect(
    documents.find((document) => document.kind === "CronJob"),
  ).toMatchObject({ metadata: { name: jobName, namespace: jobNamespace } });
});

test("the snapshot job runs under its own ServiceAccount, created in kore-backup, and not under the daily job's", async () => {
  const documents = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, egress),
  );
  const account = documents.find(
    (document) => document.kind === "ServiceAccount",
  );
  expect(account).toMatchObject({
    metadata: { name: jobName, namespace: jobNamespace },
  });
  const job = await snapshotJob();
  expect(job.serviceAccountName).toBe(jobName);
  const [daily] = documentsOf(
    renderTemplate(await flagOn(), dailyTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  expect(job.serviceAccountName).not.toBe(
    daily?.spec?.jobTemplate?.spec.template.spec.serviceAccountName,
  );
});

test("the snapshot job has the same deadline as the daily job", async () => {
  const [daily] = documentsOf(
    renderTemplate(await flagOn(), dailyTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  const [snapshot] = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  expect(snapshot?.spec?.jobTemplate?.spec.activeDeadlineSeconds).toBe(3600);
  expect(snapshot?.spec?.jobTemplate?.spec.activeDeadlineSeconds).toBe(
    daily?.spec?.jobTemplate?.spec.activeDeadlineSeconds,
  );
});

test("two snapshot runs never overlap: the CronJob forbids a concurrent run, and a failed run is not retried", async () => {
  const [cronJob] = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  expect(cronJob?.spec).toMatchObject({ concurrencyPolicy: "Forbid" });
  expect(cronJob?.spec?.jobTemplate).toMatchObject({
    spec: { backoffLimit: 0 },
  });
});

test("the job's network rule reaches only OpenBao on 8200 and the listed address on its port, and nothing else", async () => {
  const [policy] = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, egress),
  ).filter((document) => document.kind === "NetworkPolicy");
  expect(policy).toMatchObject({
    metadata: { name: jobName, namespace: jobNamespace },
    spec: {
      podSelector: { matchLabels: { "app.kubernetes.io/name": jobName } },
      policyTypes: ["Egress"],
      egress: [
        {
          to: [
            {
              namespaceSelector: {
                matchLabels: { "kubernetes.io/metadata.name": "openbao" },
              },
            },
          ],
          ports: [{ protocol: "TCP", port: 8200 }],
        },
        {
          to: [{ ipBlock: { cidr: "192.0.2.0/24" } }],
          ports: [{ protocol: "TCP", port: 443 }],
        },
      ],
    },
  });
});

test("with openbao-snapshots on and no egress address handed in, the render refuses and names the value", async () => {
  const repository = await flagOn();
  expect(() => renderTemplate(repository, snapshotTemplate)).toThrow(
    /backupJobs\.openbaoSnapshotEgress must list/,
  );
});

test("the seal key id the job is given is the current_key_id of the OpenBao config the environment gives to OpenBao", async () => {
  const job = await snapshotJob();
  expect(argOf(job, "--seal-key-id")).toBe(await openbaoSealKeyId());
  expect(argOf(job, "--seal-key-id")).toBe("kore-vps-static-seal-1");
});

test("with openbao-snapshots on and no seal key id, the render refuses before the job is written", async () => {
  const repository = await flagOn();
  expect(() =>
    renderTemplate(repository, snapshotTemplate, [
      ...egress,
      "--set-string",
      "backupJob.openbaoSealKeyId=",
    ]),
  ).toThrow(/backupJob\.openbaoSealKeyId must be handed in by kore/);
});

test("the job runs the snapshot mode for the OpenBao namespace and cluster, with both recipients", async () => {
  const job = await snapshotJob();
  const args = job.containers![0]!.args;
  expect(argOf(job, "--mode")).toBe("openbao-snapshot");
  expect(argOf(job, "--namespace")).toBe("openbao");
  expect(argOf(job, "--cluster")).toBe("openbao");
  expect(args.filter((arg) => arg === "--recipient")).toHaveLength(2);
});

test("the job reads OpenBao at the address its values name over http, and logs in with a projected token for the openbao audience", async () => {
  const job = await snapshotJob();
  expect(envOf(job)).toMatchObject({
    KORE_OPENBAO_ADDR: "http://openbao-active.openbao:8200",
    KORE_OPENBAO_TOKEN_PATH: "/var/run/secrets/openbao/token",
  });
  expect(job.volumes).toContainEqual({
    name: "openbao-token",
    projected: {
      sources: [
        {
          serviceAccountToken: {
            audience: "openbao",
            expirationSeconds: 3600,
            path: "token",
          },
        },
      ],
    },
  });
});

test("the snapshot ServiceAccount may write the freshness record, through the daily job's Role and no other", async () => {
  const documents = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, egress),
  );
  const binding = documents.find((document) => document.kind === "RoleBinding");
  expect(binding).toMatchObject({
    metadata: { namespace: freshnessNamespace },
    roleRef: {
      apiGroup: "rbac.authorization.k8s.io",
      kind: "Role",
      name: "kore-backup-daily-freshness",
    },
    subjects: [
      { kind: "ServiceAccount", name: jobName, namespace: jobNamespace },
    ],
  });
});
