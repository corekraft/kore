import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";
import { withWatcherFlags } from "./backup-watcher-render-support.js";

interface EnvVar {
  name: string;
  value?: string;
}

interface Container {
  name: string;
  args?: string[];
  env?: EnvVar[];
}

interface Document {
  kind: string;
  metadata: { name: string };
  spec?: {
    template?: {
      metadata?: { annotations?: Record<string, string> };
      spec?: { containers: Container[] };
    };
    jobTemplate?: {
      spec: { template: { spec: { containers: Container[] } } };
    };
  };
}

const watcher = "kore-backup-watcher";
const dailyCronJob = "kore-backup-daily";

function renderChart(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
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

async function bothFlagsOn(): Promise<Repository> {
  const base = await vpsRepository(true, copyFacts);
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, "backup-request-hook": true },
    },
  };
}

function watcherPod(docs: Document[]): Container[] {
  const deployment = docs.find(
    (doc) => doc.kind === "Deployment" && doc.metadata.name === watcher,
  );
  expect(deployment, `Deployment ${watcher} renders`).toBeDefined();
  return deployment!.spec!.template!.spec!.containers;
}

function databaseNamesOfDailyJob(docs: Document[]): string[] {
  const cronJob = docs.find(
    (doc) => doc.kind === "CronJob" && doc.metadata.name === dailyCronJob,
  );
  expect(cronJob, `CronJob ${dailyCronJob} renders`).toBeDefined();
  const args =
    cronJob!.spec!.jobTemplate!.spec.template.spec.containers[0]!.args ?? [];
  const flag = args.indexOf("--databases");
  const entries = JSON.parse(args[flag + 1]!) as Array<{ cluster: string }>;
  return entries.map((entry) => entry.cluster);
}

test("with both flags on, the watcher pod is scraped at /metrics on its probe port", async () => {
  const docs = documentsOf(renderChart(await bothFlagsOn()));
  const deployment = docs.find(
    (doc) => doc.kind === "Deployment" && doc.metadata.name === watcher,
  );

  expect(deployment!.spec!.template!.metadata!.annotations).toEqual({
    "prometheus.io/scrape": "true",
    "prometheus.io/port": "8081",
    "prometheus.io/path": "/metrics",
  });
});

test("with both flags on, the watcher is handed the names of the databases the daily backup dumps", async () => {
  const docs = documentsOf(renderChart(await bothFlagsOn()));
  const variable = watcherPod(docs)[0]!.env!.find(
    (entry) => entry.name === "KORE_BACKUP_DATABASES",
  );

  const handed = JSON.parse(variable!.value!) as string[];
  expect(handed.length).toBeGreaterThan(0);
  expect(handed).toEqual(databaseNamesOfDailyJob(docs));
});

test("with database-backups on and backup-request-hook absent, the watcher pod renders with KORE_WATCH_REQUESTS off", async () => {
  const base = await withWatcherFlags(true, undefined);
  expect(base.environment.features?.["backup-request-hook"]).toBeUndefined();
  const docs = documentsOf(renderChart(base));
  const variable = watcherPod(docs)[0]!.env!.find(
    (entry) => entry.name === "KORE_WATCH_REQUESTS",
  );

  expect(variable?.value).toBe("off");
});

test("with database-backups on and no backupJob handed in, the watcher Deployment refuses, naming the field and the fix", async () => {
  const base = await vpsRepository(true);
  expect(() => renderChart(base)).toThrow(
    /backupJob must be handed in by kore while database-backups is on: declare backup\.target and the backed-up databases in the environment overlay, or turn database-backups off/,
  );
});

test("two backed-up databases with the same name are refused by the render, and the message names the cause", async () => {
  const shared = await vpsRepository(true, {
    targetKind: "interim",
    services: {
      leads: { hasData: true, backedUpDatabases: ["leads-db"] },
      shop: { hasData: true, backedUpDatabases: ["leads-db"] },
    },
  });
  expect(() => renderChart(shared)).toThrow(
    /two backed-up databases are named "leads-db".*so rename one/,
  );
});

test("with database-backups off, no watcher pod renders", async () => {
  const base = await vpsRepository(false, copyFacts);
  const docs = documentsOf(renderChart(base));

  expect(
    docs.find(
      (doc) => doc.kind === "Deployment" && doc.metadata.name === watcher,
    ),
  ).toBeUndefined();
});
