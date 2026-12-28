import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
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

test("with both flags on and a blank backupJobs.namespace, the render refuses, naming backupJobs.namespace and its example kore-backup", async () => {
  const repository = await withWatcherFlags(true, true);
  expect(() =>
    renderWatcherChart(repository, [
      "--show-only",
      "templates/backup-watcher-deployment.yaml",
      "--set-string",
      "backupJobs.namespace=",
    ]),
  ).toThrow(
    /backupJobs\.namespace must be set in the platform-config values while database-backups .*for example kore-backup, or turn/,
  );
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

function refusalOf(repository: Repository, setting: string) {
  return () =>
    renderWatcherChart(repository, [
      "--show-only",
      "templates/backup-watcher-deployment.yaml",
      "--set-string",
      `${setting}=`,
    ]);
}

test("with both flags on and a blank backupJobs.watcherServiceAccount, the render refuses naming backupJobs.watcherServiceAccount and its example kore-backup-watcher, and the watcher rights template refuses first", async () => {
  expect(
    refusalOf(
      await withWatcherFlags(true, true),
      "backupJobs.watcherServiceAccount",
    ),
  ).toThrow(
    /backup-watcher-rbac\.yaml:[^)]*\): backupJobs\.watcherServiceAccount must be set .*for example kore-backup-watcher, or turn/,
  );
});

test("with both flags on and a blank backupJobs.watcherResources.cpu, the render refuses, naming backupJobs.watcherResources.cpu and its example 10m", async () => {
  expect(
    refusalOf(
      await withWatcherFlags(true, true),
      "backupJobs.watcherResources.cpu",
    ),
  ).toThrow(
    /backup-watcher-deployment\.yaml:[^)]*\): backupJobs\.watcherResources\.cpu must be set .*for example 10m, or turn/,
  );
});

test("with both flags on and a blank backupJobs.watcherResources.cpuLimit, the render refuses, naming backupJobs.watcherResources.cpuLimit and its example 100m", async () => {
  expect(
    refusalOf(
      await withWatcherFlags(true, true),
      "backupJobs.watcherResources.cpuLimit",
    ),
  ).toThrow(
    /backup-watcher-deployment\.yaml:[^)]*\): backupJobs\.watcherResources\.cpuLimit must be set .*for example 100m, or turn/,
  );
});

test("with both flags on and a blank backupJobs.watcherResources.memory, the render refuses, naming backupJobs.watcherResources.memory and its example 96Mi", async () => {
  expect(
    refusalOf(
      await withWatcherFlags(true, true),
      "backupJobs.watcherResources.memory",
    ),
  ).toThrow(
    /backup-watcher-deployment\.yaml:[^)]*\): backupJobs\.watcherResources\.memory must be set .*for example 96Mi, or turn/,
  );
});

test("with both flags on and a blank backupJob.image, the render refuses, naming backupJob.image", async () => {
  expect(
    refusalOf(await withWatcherFlags(true, true), "backupJob.image"),
  ).toThrow(
    /backup-watcher-deployment\.yaml:[^)]*\): backupJob\.image must be handed in by kore/,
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

type Flags = [database: boolean, hook?: boolean];

async function expectBaseline(flags: Flags, baseline: Flags) {
  const render = async ([database, hook]: Flags) =>
    renderWatcherChart(await withWatcherFlags(database, hook));
  const text = await render(flags);
  expect(text).toEqual(await render(baseline));
  expect(deploymentsIn(documentsOf<Document>(text))).toEqual([]);
}

test("with both flags off, the render equals the render with backup-request-hook absent and holds no Deployment in kore-backup", () =>
  expectBaseline([false, false], [false]));

test("with backup-request-hook on and database-backups off, the render equals the render with both flags off and holds no Deployment in kore-backup", () =>
  expectBaseline([false, true], [false, false]));

const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];
const digestsOfImagesWithoutTheWatcher = [
  "sha256:f14a740bf3c4a4e461bd8fcbf73ecb7c6cd6318c55497a02d0522fbfe17fe448",
  "sha256:8d3d4d49997fc11eb042c4b7a927d7aa28f12d4f4ee508f1c0129b5dc79bc4ed",
  "sha256:59b009c6e05e48b05d85a044bc8fb7753b057a9cdaf91c2e1be2506aa4e9efcd",
  "sha256:de7dc3e24a27785392c72a8e75391f3efc74600fc95a7efb448fcbe0581a1d20",
];

async function approvedBackupImage(): Promise<string> {
  const root = (await loadRepository("vps")).root;
  const approved: { images: { name: string; image: string }[] } = JSON.parse(
    await readFile(join(root, "infra/catalog/approved-images.yaml"), "utf8"),
  );
  const [entry] = approved.images.filter((e) => e.name === "kore-backup");
  assert.ok(entry, "approved-images.yaml lists kore-backup");
  return entry.image;
}

test("the approved kore-backup digest is still the v0.26.0 digest", async () => {
  expect(await approvedBackupImage()).toMatch(
    new RegExp(`@${digestsOfImagesWithoutTheWatcher[0]}$`),
  );
});

test("no overlay turns database-backups on while the approved kore-backup digest lacks the watcher's heartbeat, KORE_WATCH_REQUESTS switch and /metrics, because the watcher pod renders with it alone", async () => {
  const image = await approvedBackupImage();
  const without = digestsOfImagesWithoutTheWatcher.some((d) =>
    image.endsWith(`@${d}`),
  );
  for (const name of overlays) {
    const { features } = (await loadRepository(name)).environment;
    expect(
      without && features?.["database-backups"] === true,
      `${name} turns database-backups on while the approved kore-backup digest lacks the watcher. Approve a digest whose image has the heartbeat, reads KORE_WATCH_REQUESTS and serves /metrics, or turn database-backups off. Add a digest to this list only if its image lacks one of those three.`,
    ).toBe(false);
  }
});

const digestsOfImagesWithoutHeartbeat = [
  "sha256:f14a740bf3c4a4e461bd8fcbf73ecb7c6cd6318c55497a02d0522fbfe17fe448",
];

test("no overlay turns database-backups and backup-request-hook both on while the approved kore-backup digest has no heartbeat", async () => {
  const image = await approvedBackupImage();
  const without = digestsOfImagesWithoutHeartbeat.some((d) =>
    image.endsWith(`@${d}`),
  );
  for (const name of overlays) {
    const { features } = (await loadRepository(name)).environment;
    const both =
      features?.["database-backups"] === true &&
      features?.["backup-request-hook"] === true;
    expect(
      without && both,
      `${name} turns both flags on. Add a digest to this list only if its image has no heartbeat.`,
    ).toBe(false);
  }
});
