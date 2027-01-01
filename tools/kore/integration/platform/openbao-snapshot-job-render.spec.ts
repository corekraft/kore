import { expect, test } from "vitest";
import {
  argOf,
  dailyTemplate,
  type Document,
  documentsOf,
  egress,
  flagOn,
  jobName,
  jobNamespace,
  renderTemplate,
  resourcesOfEachContainer,
  snapshotJob,
  snapshotTemplate,
} from "./openbao-snapshot-job-support.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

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

test("the snapshot job's container reads its own Job name through the downward API, and is handed its CronJob's name", async () => {
  const env = (await snapshotJob()).containers![0]!.env;
  expect(env).toContainEqual({
    name: "KORE_SNAPSHOT_JOB",
    valueFrom: {
      fieldRef: {
        fieldPath: "metadata.labels['batch.kubernetes.io/job-name']",
      },
    },
  });
  expect(env).toContainEqual({ name: "KORE_SNAPSHOT_CRONJOB", value: jobName });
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

test("every container of the snapshot job, init containers included, has CPU and memory requests equal to its limits", async () => {
  const containers = resourcesOfEachContainer(await snapshotJob());
  expect(containers.length).toBeGreaterThan(0);
  for (const { requests, limits } of containers) {
    expect(Object.keys(requests).sort()).toEqual(["cpu", "memory"]);
    expect(requests).toEqual(limits);
  }
});

test("the golden render holds no age identity and no OpenBao static seal key, in block or flow mappings and in base64 Secret data", async () => {
  const golden = renderTemplate(await flagOn(), undefined, egress);
  const documents = documentsOf(golden);
  for (const text of [golden, ...base64SecretValuesOf(documents)]) {
    expect(text).not.toMatch(/AGE-SECRET-KEY/);
    expect(text).not.toContain("static-seal.key");
    expect(text).not.toContain("seal-host");
    expect(text).not.toContain("/openbao/seal");
  }
  const blockKeys = [
    ...golden.matchAll(/^\s*-?\s*"?([A-Za-z0-9_./-]+)"?:/gm),
  ].map((match) => match[1]!);
  const parsedKeys = documents.flatMap((document) => keysOf(document));
  const keys = [...blockKeys, ...parsedKeys];
  expect(keys.filter((key) => /identity|seal/i.test(key))).toEqual([]);
});

function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(keysOf);
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => [
    key,
    ...keysOf(child),
  ]);
}

function base64SecretValuesOf(documents: Document[]): string[] {
  return documents
    .filter((document) => document.kind === "Secret")
    .flatMap((document) =>
      Object.values((document as { data?: Record<string, string> }).data ?? {}),
    )
    .map((value) => Buffer.from(value, "base64").toString("utf8"));
}
