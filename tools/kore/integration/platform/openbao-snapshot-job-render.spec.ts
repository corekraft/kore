import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  argOf,
  awsVariablesOf,
  dailyTemplate,
  type Document,
  documentsOf,
  egress,
  flagOn,
  jobName,
  jobNamespace,
  renderTemplate,
  resourcesOf,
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

test("the seal key id the job is given is the current_key_id of the OpenBao config the environment gives to OpenBao", async () => {
  expect(argOf(await snapshotJob(), "--seal-key-id")).toBe(
    await openbaoSealKeyId(),
  );
});

test("with openbao-snapshots off, the whole chart renders no ServiceAccount, RoleBinding, NetworkPolicy or CronJob named for the snapshot job", async () => {
  const documents = documentsOf(
    renderTemplate(await vpsRepository(true, copyFacts)),
  );
  expect(documents.length).toBeGreaterThan(0);
  const kinds = ["ServiceAccount", "RoleBinding", "NetworkPolicy", "CronJob"];
  expect(
    documents.filter(
      (document) =>
        kinds.includes(document.kind) && document.metadata.name === jobName,
    ),
  ).toEqual([]);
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

test("the snapshot job has the daily job's deadline, forbids its own concurrent run, and retries no failed run", async () => {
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

function scheduleOf(cronJobs: Document[], name: string): unknown {
  return cronJobs.find((document) => document.metadata.name === name)?.spec
    ?.schedule;
}

test("the snapshot job is scheduled at the daily job's start time plus its whole deadline", async () => {
  const cronJobs = documentsOf(
    renderTemplate(await flagOn(), undefined, [
      ...egress,
      "--set-string",
      "backupJob.schedule=03:30",
    ]),
  ).filter((document) => document.kind === "CronJob");
  expect(scheduleOf(cronJobs, "kore-backup-daily")).toBe("30 03 * * *");
  expect(scheduleOf(cronJobs, jobName)).toBe("30 4 * * *");
});

test("the snapshot job wraps past midnight when the daily job starts at 23:30, so it starts at 00:30", async () => {
  const cronJobs = documentsOf(
    renderTemplate(await flagOn(), undefined, [
      ...egress,
      "--set-string",
      "backupJob.schedule=23:30",
    ]),
  ).filter((document) => document.kind === "CronJob");
  expect(scheduleOf(cronJobs, "kore-backup-daily")).toBe("30 23 * * *");
  expect(scheduleOf(cronJobs, jobName)).toBe("30 0 * * *");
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

test("an egress entry with no port refuses the render and names the port to set", async () => {
  const repository = await flagOn();
  expect(() =>
    renderTemplate(repository, snapshotTemplate, [
      "--set-json",
      'backupJobs.openbaoSnapshotEgress=[{"cidr":"192.0.2.0/24"}]',
    ]),
  ).toThrow(
    /backupJobs\.openbaoSnapshotEgress entry needs a port: set port in each entry, for example 443/,
  );
});

test("an egress entry with no cidr refuses the render and names the cidr to set", async () => {
  const repository = await flagOn();
  expect(() =>
    renderTemplate(repository, snapshotTemplate, [
      "--set-json",
      'backupJobs.openbaoSnapshotEgress=[{"port":443}]',
    ]),
  ).toThrow(
    /backupJobs\.openbaoSnapshotEgress entry needs a cidr: set cidr in each entry, for example 192\.0\.2\.0\/24/,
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

test("the snapshot ServiceAccount is bound to the daily job's freshness Role, in the freshness namespace", async () => {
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

test("the snapshot job's CPU and memory requests equal its limits", async () => {
  const { requests, limits } = resourcesOf(await snapshotJob());
  expect(Object.keys(requests).sort()).toEqual(["cpu", "memory"]);
  expect(requests).toEqual(limits);
});

test("the snapshot job's credential Secret names do not end in -read or -delete", async () => {
  const snapshotVariables = awsVariablesOf(await snapshotJob());
  for (const variable of snapshotVariables) {
    expect(variable.valueFrom?.secretKeyRef.name).not.toMatch(
      /-(read|delete)$/,
    );
  }
});

test("the snapshot job reads the daily job's credential Secret keys", async () => {
  const [daily] = documentsOf(
    renderTemplate(await flagOn(), dailyTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  const dailyVariables = awsVariablesOf(
    daily!.spec!.jobTemplate!.spec.template.spec,
  );
  const snapshotVariables = awsVariablesOf(await snapshotJob());
  expect(snapshotVariables.map((variable) => variable.name)).toEqual([
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
  ]);
  expect(snapshotVariables).toEqual(dailyVariables);
});

test("the golden render holds no age identity and no OpenBao static seal key", async () => {
  const golden = renderTemplate(await flagOn(), undefined, egress);
  expect(golden).not.toMatch(/AGE-SECRET-KEY/);
  expect(golden).not.toContain("static-seal.key");
  expect(golden).not.toContain("seal-host");
  expect(golden).not.toContain("/openbao/seal");
  const keys = [...golden.matchAll(/^\s*-?\s*"?([A-Za-z0-9_./-]+)"?:/gm)].map(
    (match) => match[1]!,
  );
  expect(keys.filter((key) => /identity|seal/i.test(key))).toEqual([]);
});
