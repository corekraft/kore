import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot, type Repository } from "../../src/config/index.js";
import { openBaoRestoreServiceAccount } from "../../src/cluster/restore-openbao-run.js";
import {
  argOf,
  dailyTemplate,
  documentsOf,
  egress,
  flagOn,
  jobName,
  jobNamespace,
  renderTemplate,
  snapshotJob,
  snapshotTemplate,
} from "./openbao-snapshot-job-support.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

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

async function tlsOn(): Promise<Repository> {
  const repository = await flagOn();
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "openbao-listener-tls": true,
      },
    },
  };
}

test("the seal key id the job is given is the current_key_id of the OpenBao config the environment gives to OpenBao", async () => {
  expect(argOf(await snapshotJob(), "--seal-key-id")).toBe(
    await openbaoSealKeyId(),
  );
});

test("with openbao-snapshots off, the whole chart renders the same bytes as before this change", async () => {
  const text = renderTemplate(await vpsRepository(true, copyFacts));
  expect(createHash("sha256").update(text).digest("hex")).toBe(
    "b8e3d983653fc596727776bce91ad116f2ee89303d36d266ee4682d4c56eaa11",
  );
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

test("the restore ServiceAccount is declared beside the snapshot job's, in kore-backup, under the same flag, with no token mounted", async () => {
  const accounts = documentsOf(
    renderTemplate(await flagOn(), snapshotTemplate, egress),
  ).filter((document) => document.kind === "ServiceAccount");
  expect(accounts).toContainEqual(
    expect.objectContaining({
      automountServiceAccountToken: false,
      metadata: expect.objectContaining({
        name: openBaoRestoreServiceAccount,
        namespace: jobNamespace,
      }),
    }),
  );
});

test("no role binding names the restore ServiceAccount, so it can reach nothing in the cluster", async () => {
  const bound = documentsOf(renderTemplate(await flagOn(), undefined, egress))
    .filter((document) => document.kind.endsWith("RoleBinding"))
    .filter((document) =>
      (document.subjects ?? []).some(
        (subject) => subject.name === openBaoRestoreServiceAccount,
      ),
    );
  expect(bound).toEqual([]);
});

test("with openbao-snapshots off, the restore ServiceAccount is not rendered", async () => {
  const text = renderTemplate(await vpsRepository(true, copyFacts));
  expect(text).not.toContain(openBaoRestoreServiceAccount);
});

test("the snapshot job has the daily job's deadline, and two runs never overlap: the CronJob forbids a concurrent run and a failed run is not retried", async () => {
  const cronJobs = documentsOf(
    renderTemplate(await flagOn(), undefined, egress),
  ).filter((document) => document.kind === "CronJob");
  const snapshot = cronJobs.find(
    (document) => document.metadata.name === jobName,
  )?.spec;
  const daily = cronJobs.find(
    (document) => document.metadata.name === "kore-backup-daily",
  )?.spec;
  expect(snapshot).toMatchObject({
    concurrencyPolicy: "Forbid",
    jobTemplate: { spec: { backoffLimit: 0, activeDeadlineSeconds: 3600 } },
  });
  expect(snapshot?.jobTemplate?.spec.activeDeadlineSeconds).toBe(
    daily?.jobTemplate?.spec.activeDeadlineSeconds,
  );
});

test("the job's network rule reaches only kube-dns on 53, OpenBao on 8200 and the listed address on its port, and nothing else", async () => {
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
                matchLabels: { "kubernetes.io/metadata.name": "kube-system" },
              },
              podSelector: { matchLabels: { "k8s-app": "kube-dns" } },
            },
          ],
          ports: [
            { protocol: "UDP", port: 53 },
            { protocol: "TCP", port: 53 },
          ],
        },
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

test("the job is handed the openbao-snapshots flag state as on, since the chart renders it only while the flag is on", async () => {
  expect(argOf(await snapshotJob(), "--openbao-snapshots")).toBe("on");
});

test("the job reads OpenBao at the address its values name over http, and logs in with a projected token for the openbao audience", async () => {
  const job = await snapshotJob();
  expect(job.containers![0]!.env).toEqual(
    expect.arrayContaining([
      {
        name: "KORE_OPENBAO_ADDR",
        value: "http://openbao-active.openbao:8200",
      },
      {
        name: "KORE_OPENBAO_TOKEN_PATH",
        value: "/var/run/secrets/openbao/token",
      },
    ]),
  );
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
    metadata: { namespace: "kore-backup-freshness" },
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

test("with openbao-listener-tls off, the job mounts no OpenBao CA and reads OpenBao over http", async () => {
  const job = await snapshotJob();
  expect(job.volumes).not.toContainEqual(
    expect.objectContaining({ name: "openbao-ca" }),
  );
  expect(job.containers![0]!.env).toContainEqual({
    name: "KORE_OPENBAO_ADDR",
    value: "http://openbao-active.openbao:8200",
  });
});

test("with openbao-listener-tls on, the job mounts the CA ConfigMap's ca.crt read-only and reads OpenBao over https, trusting that CA file", async () => {
  const repository = await tlsOn();
  const [cronJob] = documentsOf(
    renderTemplate(repository, snapshotTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  const job = cronJob!.spec!.jobTemplate!.spec.template.spec;
  expect(job.volumes).toContainEqual({
    name: "openbao-ca",
    configMap: {
      name: "openbao-ca",
      items: [{ key: "ca.crt", path: "ca.crt" }],
    },
  });
  expect(job.containers![0]!.volumeMounts).toContainEqual({
    name: "openbao-ca",
    mountPath: "/var/run/secrets/openbao-ca",
    readOnly: true,
  });
  expect(job.containers![0]!.env).toEqual(
    expect.arrayContaining([
      {
        name: "KORE_OPENBAO_ADDR",
        value: "https://openbao-active.openbao:8200",
      },
      {
        name: "KORE_OPENBAO_CA_FILE",
        value: "/var/run/secrets/openbao-ca/ca.crt",
      },
    ]),
  );
});

test("with openbao-listener-tls on and no https address handed in, the render refuses and names the value", async () => {
  const repository = await tlsOn();
  expect(() =>
    renderTemplate(repository, snapshotTemplate, [
      ...egress,
      "--set-string",
      "backupJobs.openbaoTlsAddress=",
    ]),
  ).toThrow(/backupJobs\.openbaoTlsAddress must be set/);
});
