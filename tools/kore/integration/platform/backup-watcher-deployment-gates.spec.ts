import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import {
  documentsOf,
  renderWatcherChart,
  withWatcherFlags,
} from "./backup-watcher-render-support.js";

interface Document {
  kind: string;
  metadata: { name: string; namespace?: string };
}

const backupNamespace = "kore-backup";

function deploymentsIn(docs: Document[]): Document[] {
  return docs.filter(
    (doc) =>
      doc.kind === "Deployment" && doc.metadata.namespace === backupNamespace,
  );
}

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
