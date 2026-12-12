import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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

const passwordDirectory = "/var/run/kore-backup/passwords";
const recipients = [
  "age1aglys0k0t0veac06u7qxwnnss58830kckc6fdn4y049dzvejx4vsl2f0hu",
  "age15rqqd3c7t086rv5twzel6yf6k86qqc4p39gdgsau2d846puf94ese5axdq",
];

const claim = (service: string) => ({
  service,
  database: `${service}-db`,
  namespace: `${service}--vps`,
  cluster: `${service}-db`,
  postgresDatabase: "app",
  host: `${service}-db-dump.${service}--vps.svc`,
  user: "app_backup",
  passwordSecret: `${service}-db-backup`,
});

const databases = ["leads", "shop"].map(claim);

const contractJob = {
  schedule: "03:30",
  credentialSecret: "kore-backup-target-test",
  recipients,
  image: `registry.example/kore-backup@sha256:${"0".repeat(64)}`,
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backup-test",
    region: "local",
    pathStyle: true,
    kind: "interim",
  },
  databases,
};

type Job = Record<string, unknown>;

interface Container {
  image: string;
  args: string[];
  env: unknown[];
  resources: {
    requests: Record<string, string>;
    limits: Record<string, string>;
  };
  securityContext: unknown;
  volumeMounts?: unknown[];
}

interface PodSpec {
  restartPolicy: string;
  automountServiceAccountToken: boolean;
  securityContext: unknown;
  containers: Container[];
  volumes?: unknown[];
}

interface CronJob {
  metadata: { name: string; namespace: string };
  spec: {
    schedule: string;
    concurrencyPolicy: string;
    jobTemplate: {
      spec: {
        backoffLimit: number;
        activeDeadlineSeconds: number;
        template: { spec: PodSpec };
      };
    };
  };
}

function render(
  repository: Repository,
  job: Job | undefined,
  extra: string[] = [],
): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  const args = withoutKoreJob(helmTemplateArgs(repository, component));
  const handed =
    job === undefined ? [] : ["--set-json", `backupJob=${JSON.stringify(job)}`];
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [...args, ...handed, ...extra]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function renderAsKore(repository: Repository, extra: string[]): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...extra,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function withoutKoreJob(args: string[]): string[] {
  const index = args.findIndex((arg) => arg.startsWith("backupJob="));
  return index < 0
    ? args
    : [...args.slice(0, index - 1), ...args.slice(index + 1)];
}

function cronJob(text: string): CronJob {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  const found = json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): CronJob => JSON.parse(line));
  assert.equal(found.length, 1, "the job renders exactly one document");
  return found[0]!;
}

async function jobOf(job: Job = contractJob, extra: string[] = []) {
  const repository = await vpsRepository(true, copyFacts);
  const text = render(repository, job, [
    "--show-only",
    "templates/backup-job.yaml",
    ...extra,
  ]);
  return cronJob(text);
}

function podOf(job: CronJob): PodSpec {
  return job.spec.jobTemplate.spec.template.spec;
}

function programOf(job: CronJob): Container {
  return podOf(job).containers[0]!;
}

test("with database-backups on, the render holds one daily CronJob in kore-backup that never overlaps a run still going and never retries", async () => {
  const job = await jobOf();
  expect(job).toMatchObject({
    metadata: { name: "kore-backup-daily", namespace: "kore-backup" },
    spec: {
      schedule: "30 03 * * *",
      concurrencyPolicy: "Forbid",
      jobTemplate: { spec: { backoffLimit: 0 } },
    },
  });
  expect(podOf(job)).toMatchObject({
    restartPolicy: "Never",
    automountServiceAccountToken: false,
  });
  expect(programOf(job).image).toBe(contractJob.image);
});

test("the job's pod takes its deadline from the chart values, so a pod that cannot start or a hung dump fails and the next daily run is not held back", async () => {
  const job = await jobOf();
  expect(job.spec.jobTemplate.spec.activeDeadlineSeconds).toBe(3600);
  const shorter = await jobOf(contractJob, [
    "--set",
    "backupJobs.deadlineSeconds=900",
  ]);
  expect(shorter.spec.jobTemplate.spec.activeDeadlineSeconds).toBe(900);
});

test("with database-backups on and a blank backupJobs.deadlineSeconds, the render refuses, naming the value and its flag", async () => {
  await expect(
    jobOf(contractJob, ["--set-string", "backupJobs.deadlineSeconds="]),
  ).rejects.toThrow(
    /backupJobs\.deadlineSeconds must be set in the platform-config values while database-backups is on/,
  );
});

test("the overlay's HH:MM schedule becomes the cron minute, then the hour, keeping its digits", async () => {
  const job = await jobOf({ ...contractJob, schedule: "07:05" });
  expect(job.spec.schedule).toBe("05 07 * * *");
});

test("the job's arguments are the program's: the environment, one recipient flag per recipient, the databases as JSON and the password directory", async () => {
  const args = programOf(await jobOf()).args;
  const databasesAt = args.indexOf("--databases");
  assert.ok(databasesAt > 0, "the job hands the databases to the program");
  expect(args.slice(0, databasesAt)).toEqual([
    "--environment",
    "vps",
    "--recipient",
    recipients[0],
    "--recipient",
    recipients[1],
  ]);
  expect(JSON.parse(args[databasesAt + 1]!)).toEqual(databases);
  expect(args.slice(databasesAt + 2)).toEqual([
    "--password-dir",
    passwordDirectory,
  ]);
});

test("the job takes its target from the handed values and its two AWS keys from the credential Secret", async () => {
  const secretKey = (key: string) => ({
    name: key,
    valueFrom: {
      secretKeyRef: { name: "kore-backup-target-test", key },
    },
  });
  expect(programOf(await jobOf()).env).toEqual([
    { name: "KORE_BACKUP_ENDPOINT", value: "https://s3.example.com" },
    { name: "KORE_BACKUP_BUCKET", value: "kore-backup-test" },
    { name: "KORE_BACKUP_REGION", value: "local" },
    { name: "KORE_BACKUP_PATH_STYLE", value: "true" },
    { name: "KORE_BACKUP_KIND", value: "interim" },
    secretKey("AWS_ACCESS_KEY_ID"),
    secretKey("AWS_SECRET_ACCESS_KEY"),
  ]);
});

test("no age identity and no delete credential appears in any object the job renders", async () => {
  const text = render(await vpsRepository(true, copyFacts), contractJob, [
    "--show-only",
    "templates/backup-job.yaml",
  ]);
  expect(text).not.toMatch(/AGE-SECRET-KEY/);
  expect(text).not.toMatch(/delete/i);
});

test("each backed-up database's password copy is projected into the password directory under its cluster name, optional, so one missing copy cannot stop the pod from starting", async () => {
  const job = await jobOf();
  const source = (cluster: string) => ({
    secret: {
      name: `${cluster}-backup`,
      items: [{ key: "password", path: cluster }],
      optional: true,
    },
  });
  expect(podOf(job).volumes).toEqual([
    {
      name: "passwords",
      projected: { sources: [source("leads-db"), source("shop-db")] },
    },
  ]);
  expect(programOf(job).volumeMounts).toEqual([
    { name: "passwords", mountPath: passwordDirectory, readOnly: true },
  ]);
});

test("the job's CPU and memory requests equal its limits, and both come from the chart values", async () => {
  expect(programOf(await jobOf()).resources).toEqual({
    requests: { cpu: "250m", memory: "384Mi" },
    limits: { cpu: "250m", memory: "384Mi" },
  });
  const changed = programOf(
    await jobOf(contractJob, ["--set", "backupJobs.resources.cpu=500m"]),
  );
  expect(changed.resources.requests.cpu).toBe("500m");
  expect(changed.resources.limits.cpu).toBe("500m");
});

test("the job runs as an unprivileged user with no service account token, no privilege escalation and a read-only root filesystem", async () => {
  const job = await jobOf();
  expect(podOf(job).securityContext).toEqual({
    runAsNonRoot: true,
    runAsUser: 65532,
    seccompProfile: { type: "RuntimeDefault" },
  });
  expect(programOf(job).securityContext).toEqual({
    allowPrivilegeEscalation: false,
    readOnlyRootFilesystem: true,
    capabilities: { drop: ["ALL"] },
  });
});

test("with an empty database list the job still renders, with an empty JSON list and no password volume, so the program fails the run", async () => {
  const job = await jobOf({ ...contractJob, databases: [] });
  expect(programOf(job).args).toContain("[]");
  expect(podOf(job).volumes).toBeUndefined();
  expect(programOf(job).volumeMounts).toBeUndefined();
});

test("with database-backups on and no backupJob handed in, the render refuses, naming the field and the fix", async () => {
  const repository = await vpsRepository(true, copyFacts);
  expect(() =>
    render(repository, undefined, ["--show-only", "templates/backup-job.yaml"]),
  ).toThrow(/backupJob must be handed in by kore while database-backups is on/);
});

test("with database-backups on and no backupJob.target, the render refuses, naming the target field", async () => {
  await expect(jobOf({ ...contractJob, target: undefined })).rejects.toThrow(
    /backupJob\.target must be handed in by kore while database-backups is on/,
  );
});

test("with database-backups off, no job renders, and a render handed a backupJob is byte-identical to one without it", async () => {
  const off = await vpsRepository(false, copyFacts);
  const without = render(off, undefined);
  expect(without).not.toMatch(/kind: CronJob/);
  expect(render(off, contractJob)).toBe(without);
});

const platformOwnedClaim = {
  ...claim("keycloak"),
  namespace: "keycloak",
  host: "keycloak-db-dump.keycloak.svc",
};

test("through the values kore itself hands, with platform-portal on the job takes the overlay's target, each service's claim databases and the platform-owned keycloak-db with their password copies", async () => {
  const repository = await vpsRepository(true, copyFacts, true);
  const job = cronJob(
    renderAsKore(repository, ["--show-only", "templates/backup-job.yaml"]),
  );
  const args = programOf(job).args;
  const at = args.indexOf("--databases");
  assert.ok(at > 0, "kore hands the job its databases");
  expect(JSON.parse(args[at + 1]!)).toEqual([...databases, platformOwnedClaim]);
  expect(programOf(job).env).toContainEqual({
    name: "KORE_BACKUP_KIND",
    value: "interim",
  });
});

test("with database-backups on the rendered daily job matches the golden flag-on render", async () => {
  const job = cronJob(
    render(await vpsRepository(true, copyFacts), contractJob, [
      "--show-only",
      "templates/backup-job.yaml",
    ]),
  );
  expect(job).toEqual(
    JSON.parse(
      await readFile(
        join(
          await findRoot(),
          "tools/kore/integration/platform/backup-job-flag-on.json",
        ),
        "utf8",
      ),
    ),
  );
});
