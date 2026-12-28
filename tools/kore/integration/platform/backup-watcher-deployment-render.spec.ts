import assert from "node:assert/strict";
import { expect, test } from "vitest";
import { type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import {
  documentsOf,
  renderWatcherChart,
  withWatcherFlags,
} from "./backup-watcher-render-support.js";

interface Container {
  image?: string;
  command?: string[];
  args?: string[];
  resources?: {
    requests?: Record<string, string>;
    limits?: Record<string, string>;
  };
}

interface Document {
  kind: string;
  metadata: { name: string; namespace?: string };
  spec?: {
    replicas?: number;
    strategy?: { type?: string };
    selector?: { matchLabels?: Record<string, string> };
    template?: {
      metadata?: { labels?: Record<string, string> };
      spec?: {
        serviceAccountName?: string;
        automountServiceAccountToken?: boolean;
        containers?: Container[];
      };
    };
    jobTemplate?: {
      spec?: { template?: { spec?: { containers?: Container[] } } };
    };
  };
}

const watcher = "kore-backup-watcher";
const backupNamespace = "kore-backup";
const dailyCronJob = "kore-backup-daily";
const watcherCommand = [
  "/nodejs/bin/node",
  "/app/dist/src/cluster/backup-request-watch-main.js",
];

function deploymentsIn(docs: Document[]): Document[] {
  return docs.filter(
    (doc) =>
      doc.kind === "Deployment" && doc.metadata.namespace === backupNamespace,
  );
}

function named(docs: Document[], kind: string, name: string): Document {
  const found = docs.find(
    (doc) => doc.kind === kind && doc.metadata.name === name,
  );
  expect(found, `${kind} ${name} renders`).toBeDefined();
  return found!;
}

function handedBackupImage(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  const handed = helmTemplateArgs(repository, component).find((arg) =>
    arg.startsWith("backupJob="),
  );
  assert.ok(handed, "kore hands a backupJob argument to the chart");
  return JSON.parse(handed.slice("backupJob=".length)).image;
}

async function renderedDocs(): Promise<Document[]> {
  return documentsOf<Document>(
    renderWatcherChart(await withWatcherFlags(true, true)),
  );
}

async function renderedDeployment(): Promise<Document> {
  return named(await renderedDocs(), "Deployment", watcher);
}

test("with both flags on, the render holds the Deployment kore-backup-watcher as the only Deployment in kore-backup", async () => {
  const deployments = deploymentsIn(await renderedDocs());
  expect(deployments.map((doc) => doc.metadata.name)).toEqual([watcher]);
});

test("with both flags on, the Deployment runs one replica with the Recreate strategy", async () => {
  const { spec } = await renderedDeployment();
  expect(spec?.replicas).toBe(1);
  expect(spec?.strategy).toEqual({ type: "Recreate" });
});

test("with both flags on, the Deployment selector labels equal the pod labels and name the watcher", async () => {
  const { spec } = await renderedDeployment();
  expect(spec?.selector?.matchLabels).toEqual(spec?.template?.metadata?.labels);
  expect(spec?.selector?.matchLabels).toEqual({
    "app.kubernetes.io/name": watcher,
    "app.kubernetes.io/managed-by": "Helm",
  });
});

test("with both flags on, the pod runs as the watcher ServiceAccount that the rights template renders", async () => {
  const docs = await renderedDocs();
  const account = named(docs, "ServiceAccount", watcher);
  expect(named(docs, "Deployment", watcher).spec?.template?.spec).toMatchObject(
    { serviceAccountName: account.metadata.name },
  );
});

test("the pod takes its ServiceAccount name from backupJobs.watcherServiceAccount", async () => {
  const renamed = "kore-backup-watcher-test";
  const docs = documentsOf<Document>(
    renderWatcherChart(await withWatcherFlags(true, true), [
      "--set",
      `backupJobs.watcherServiceAccount=${renamed}`,
    ]),
  );
  const pod = named(docs, "Deployment", watcher).spec?.template?.spec;
  expect(pod?.serviceAccountName).toBe(renamed);
  named(docs, "ServiceAccount", renamed);
});

test("with both flags on, the pod sets automountServiceAccountToken to true", async () => {
  const pod = (await renderedDeployment()).spec?.template?.spec;
  expect(pod?.automountServiceAccountToken).toBe(true);
});

test("with both flags on, the container image is backupJob.image, pinned by a sha256 digest, and equals the image of the daily CronJob", async () => {
  const repository = await withWatcherFlags(true, true);
  const docs = documentsOf<Document>(renderWatcherChart(repository));
  const [container] =
    named(docs, "Deployment", watcher).spec?.template?.spec?.containers ?? [];
  const [cronContainer] =
    named(docs, "CronJob", dailyCronJob).spec?.jobTemplate?.spec?.template?.spec
      ?.containers ?? [];
  expect(container?.image).toBe(handedBackupImage(repository));
  expect(container?.image).toMatch(/@sha256:[0-9a-f]{64}$/);
  expect(container?.image).toBe(cronContainer?.image);
});

test("with both flags on, the container command is the node path of the watcher program and the container has no args", async () => {
  const containers =
    (await renderedDeployment()).spec?.template?.spec?.containers ?? [];
  expect(containers).toHaveLength(1);
  expect(containers[0]?.command).toEqual(watcherCommand);
  expect(containers[0]?.args).toBeUndefined();
});

test("with both flags on, the watcher container requests 10m of CPU and 96Mi of memory", async () => {
  const [container] =
    (await renderedDeployment()).spec?.template?.spec?.containers ?? [];
  expect(container?.resources?.requests).toEqual({
    cpu: "10m",
    memory: "96Mi",
  });
});

test("with both flags on, the watcher container limits CPU to 100m and its memory limit equals its 96Mi memory request", async () => {
  const [container] =
    (await renderedDeployment()).spec?.template?.spec?.containers ?? [];
  expect(container?.resources?.limits).toEqual({
    cpu: "100m",
    memory: "96Mi",
  });
  expect(container?.resources?.limits?.memory).toBe(
    container?.resources?.requests?.memory,
  );
});

test("with both flags on, the Deployment adds one object to the watcher rights and leaves every other object equal to the render with the hook off, but for the BackupRequest definition, which the hook changes", async () => {
  const withHook = await renderedDocs();
  const withoutHook = documentsOf<Document>(
    renderWatcherChart(await withWatcherFlags(true, false)),
  );
  const isWatcher = (doc: Document) => doc.metadata.name.startsWith(watcher);
  const isBackupRequest = (doc: Document) =>
    doc.metadata.name === "backuprequests.backup.kore.dev";
  const rights = documentsOf<Document>(
    renderWatcherChart(await withWatcherFlags(true, true), [
      "--show-only",
      "templates/backup-watcher-rbac.yaml",
    ]),
  );
  const otherObjects = (docs: Document[]) =>
    docs.filter((doc) => !isWatcher(doc) && !isBackupRequest(doc));
  expect(otherObjects(withHook)).toEqual(otherObjects(withoutHook));
  const watcherObjects = withHook.filter(isWatcher);
  expect(watcherObjects).toHaveLength(rights.length + 1);
  expect(
    watcherObjects.filter((doc) => doc.kind === "Deployment"),
  ).toHaveLength(1);
  expect(watcherObjects.filter((doc) => doc.kind !== "Deployment")).toEqual(
    rights,
  );
});
