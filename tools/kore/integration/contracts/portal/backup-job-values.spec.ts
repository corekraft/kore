import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
  type Repository,
} from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { backupCopyDocuments } from "../../../src/security/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const run = promisify(execFile);

const contractNames: Record<string, string> = {
  namespace: "kore-backup",
  dailyCronJob: "kore-backup-daily",
  openbaoSnapshotCronJob: "kore-backup-openbao-snapshot",
  weeklyRestoreDrillCronJob: "kore-backup-weekly-restore-drill",
  freshnessNamespace: "kore-backup-freshness",
  freshnessConfigMap: "kore-backup-freshness",
  lastSuccessTimestampMetric: "kore:backup_last_success_timestamp_seconds",
  lastSuccessSizeMetric: "kore:backup_last_success_size_bytes",
};

const backupFactsArgs = [
  "--set-json",
  `backupFacts=${JSON.stringify({ targetKind: "off-host", services: {} })}`,
  "--set-json",
  `backupCopyDocuments=${JSON.stringify(backupCopyDocuments({ features: { "database-backups": true } }, []))}`,
  "--set-json",
  `backupJob=${JSON.stringify({
    schedule: "03:30",
    credentialSecret: "kore-backup-target-test",
    recipients: [],
    image: `registry.example/kore-backup@sha256:${"0".repeat(64)}`,
    target: {
      endpoint: "https://s3.example.com",
      bucket: "kore-backup-test",
      region: "local",
      pathStyle: true,
      kind: "off-host",
    },
    databases: [],
  })}`,
];

const openbaoSnapshotArgs = [
  "--set-json",
  `backupJobs.openbaoSnapshotEgress=${JSON.stringify([{ cidr: "192.0.2.0/24", port: 443 }])}`,
  "--set-string",
  "backupJob.openbaoSealKeyId=kore-vps-static-seal-1",
];

const blankJobArgs = Object.keys(contractNames).flatMap((key) => [
  "--set-string",
  `backupJobs.${key}=`,
]);

function withFlags(
  repository: Repository,
  flags: Record<string, boolean>,
): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...flags },
    },
  };
}

async function render(
  repository: Repository,
  extra: string[] = [],
): Promise<string> {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  );
  assert.ok(component, "kore-platform-config is in the catalog");
  const args = [
    ...helmTemplateArgs(repository, component),
    ...platformHelmArgs(repository.environment, component.name),
    ...extra,
  ];
  const { stdout } = await run(
    "helm",
    withAbsoluteChart(repository, component, args),
    { cwd: repository.root },
  );
  return stdout;
}

async function refusal(
  repository: Repository,
  extra: string[],
): Promise<string> {
  try {
    await render(repository, extra);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("the render was expected to refuse, and it did not");
}

test("the platform-config values name the backup jobs, their namespace, the freshness ConfigMap and the two metrics as the backup contract names them", async () => {
  const root = await findRoot();
  for (const [key, expected] of Object.entries(contractNames)) {
    const { stdout } = await run(
      "helm",
      [
        "show",
        "values",
        "infra/charts/platform-config",
        "--jsonpath",
        `{.backupJobs.${key}}`,
      ],
      { cwd: root },
    );
    assert.equal(stdout, expected, key);
  }
});

const jobSizing: Record<string, string> = { cpu: "250m", memory: "384Mi" };

test("the platform-config values declare the backup job's CPU request and memory request once, as 250m and 384Mi", async () => {
  const root = await findRoot();
  for (const [key, expected] of Object.entries(jobSizing)) {
    const { stdout } = await run(
      "helm",
      [
        "show",
        "values",
        "infra/charts/platform-config",
        "--jsonpath",
        `{.backupJobs.resources.${key}}`,
      ],
      { cwd: root },
    );
    assert.equal(stdout, expected, key);
  }
});

for (const environment of ["local", "vps", "managed-example"]) {
  test(`with database-backups and openbao-snapshots off, a ${environment} render does not read the backup job values, so blanking them changes no byte`, async () => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.["database-backups"], false);
    assert.equal(repository.environment.features?.["openbao-snapshots"], false);
    assert.equal(
      await render(repository, blankJobArgs),
      await render(repository),
    );
  }, 60_000);
}

test("with both backup flags on and the job values set, the vps platform-config renders", async () => {
  const repository = withFlags(await loadRepository("vps"), {
    "database-backups": true,
    "openbao-snapshots": true,
  });
  const rendered = await render(repository, [
    ...backupFactsArgs,
    ...openbaoSnapshotArgs,
  ]);
  assert.match(rendered, /^kind: ConfigMap$/m);
});

test("with database-backups on, a blank dump CronJob name refuses the render and names the value and its flag", async () => {
  const repository = withFlags(await loadRepository("vps"), {
    "database-backups": true,
  });
  const message = await refusal(repository, [
    ...backupFactsArgs,
    "--set-string",
    "backupJobs.dailyCronJob=",
  ]);
  assert.match(message, /backupJobs\.dailyCronJob must be set/);
  assert.match(message, /database-backups/);
});

test("with openbao-snapshots on, a blank OpenBao snapshot CronJob name refuses the render and names the value and its flag", async () => {
  const repository = withFlags(await loadRepository("vps"), {
    "database-backups": true,
    "openbao-snapshots": true,
  });
  const message = await refusal(repository, [
    ...backupFactsArgs,
    ...openbaoSnapshotArgs,
    "--set-string",
    "backupJobs.openbaoSnapshotCronJob=",
  ]);
  assert.match(message, /backupJobs\.openbaoSnapshotCronJob must be set/);
  assert.match(message, /openbao-snapshots/);
});
