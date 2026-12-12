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
  databases: ["leads", "shop"].map(claim),
};

function withoutKoreJob(args: string[]): string[] {
  const index = args.findIndex((arg) => arg.startsWith("backupJob="));
  return index < 0
    ? args
    : [...args.slice(0, index - 1), ...args.slice(index + 1)];
}

function renderJob(repository: Repository, job: object): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...withoutKoreJob(helmTemplateArgs(repository, component)),
      "--set-json",
      `backupJob=${JSON.stringify(job)}`,
      "--show-only",
      "templates/backup-job.yaml",
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function parseCronJob(text: string): unknown {
  return JSON.parse(
    execFileSync("yq", ["-o=json", "-I=0", "."], {
      input: text,
      encoding: "utf8",
    }),
  );
}

test("with database-backups on the rendered daily job matches the golden flag-on render", async () => {
  const job = parseCronJob(
    renderJob(await vpsRepository(true, copyFacts), contractJob),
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
