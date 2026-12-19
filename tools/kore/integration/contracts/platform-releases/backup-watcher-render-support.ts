import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  loadRepository,
  type ApprovedImageManifest,
  type BackupFacts,
  type Repository,
} from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const recipients = [
  "age1aglys0k0t0veac06u7qxwnnss58830kckc6fdn4y049dzvejx4vsl2f0hu",
  "age15rqqd3c7t086rv5twzel6yf6k86qqc4p39gdgsau2d846puf94ese5axdq",
];

const facts: BackupFacts = {
  targetKind: "interim",
  services: {
    leads: { hasData: true, backedUpDatabases: ["leads-db"] },
    shop: { hasData: true, backedUpDatabases: ["shop-db"] },
  },
};

function withBackupImage(
  approved: ApprovedImageManifest,
): ApprovedImageManifest {
  return {
    ...approved,
    images: approved.images.map((entry) =>
      entry.name === "kore-backup"
        ? {
            ...entry,
            image: `registry.example/kore-backup@sha256:${"0".repeat(64)}`,
          }
        : entry,
    ),
  };
}

async function backupRepository(): Promise<Repository> {
  const repository = await loadRepository("vps");
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "database-backups": true,
        "platform-portal": false,
      },
      backup: {
        schedule: "03:30",
        target: {
          endpoint: "https://s3.example.com",
          bucket: "kore-backup-test",
          region: "local",
          pathStyle: true,
          kind: "interim",
          credentials: { secret: "kore-backup-target-test" },
        },
        retention: { daily: 14 },
      },
    },
    backupFacts: facts,
    sopsRecipients: recipients,
    approved: withBackupImage(repository.approved),
  };
}

export interface JobSpec {
  template: {
    spec: {
      serviceAccountName?: string;
      containers: { image: string }[];
      [field: string]: unknown;
    };
  };
  [field: string]: unknown;
}

interface RenderedDocument {
  kind: string;
  metadata: { name: string };
  spec: { jobTemplate: { spec: JobSpec } };
}

export async function dailyJobTemplate(cronJobName: string): Promise<JobSpec> {
  const repository = await backupRepository();
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  const rendered = execFileSync(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    { cwd: repository.root, encoding: "utf8" },
  );
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: rendered,
    encoding: "utf8",
  });
  const cron = json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): RenderedDocument => JSON.parse(line))
    .find(
      (document) =>
        document.kind === "CronJob" && document.metadata.name === cronJobName,
    );
  assert.ok(cron, `the render holds the CronJob ${cronJobName}`);
  return cron.spec.jobTemplate.spec;
}
