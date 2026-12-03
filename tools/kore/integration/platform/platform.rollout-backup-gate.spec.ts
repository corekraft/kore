import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  guardRollout,
  openbaoSnapshotSubject,
  readReleaseFiles,
  type OnDemandBackup,
  type ReleaseFiles,
  type RestorableCheck,
  type RolloutBackupOptions,
} from "../../src/platform/index.js";

const PINS = {
  composition: "0.0.0-aaa111",
  cloudnativePg: "0.29.1",
  openbaoChart: "0.30.8",
  openbaoImage: "2.7.3@sha256:old",
  openbaoValues: "2.7.3@sha256:old",
  openbaoMirror: "2.7.3@sha256:old",
  k3s: "v1.37.2+k3s1",
  unrelated: "0.0.0-bbb222",
};

type Pins = typeof PINS;

const environment = { features: { "database-backups": true } };

const stale: () => RestorableCheck = () => ({
  restorable: false,
  reason: "no backup of app is under 24 hours old",
});

const CHANGES: [string, Partial<Pins>][] = [
  ["CloudNativePG", { cloudnativePg: "0.30.0" }],
  ["the PostgreSQL composition", { composition: "0.0.0-ccc333" }],
  ["OpenBao", { openbaoChart: "0.31.0" }],
  ["the k3s version", { k3s: "v1.38.0+k3s1" }],
];

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "rollout-backup-gate-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function releasePaths(release: string): Record<keyof ReleaseFiles, string> {
  const dir = join(root, release);
  return {
    platformChartsLock: join(dir, "platform-charts.lock.json"),
    catalogVersions: join(dir, "infra", "catalog", "versions.yaml"),
    openbaoValues: join(
      dir,
      "infra",
      "environments",
      "common",
      "values",
      "openbao.yaml",
    ),
    openbaoMirrorValues: join(
      dir,
      "infra",
      "environments",
      "vps",
      "values",
      "mirror",
      "openbao.yaml",
    ),
    k3sDefaults: join(
      dir,
      "infra",
      "hosts",
      "vps",
      "roles",
      "k3s",
      "defaults",
      "main.yaml",
    ),
  };
}

async function writeText(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

async function writeRelease(release: string, pins: Pins): Promise<void> {
  const paths = releasePaths(release);
  await writeText(
    paths.platformChartsLock,
    JSON.stringify({
      version: 1,
      entries: {
        "kore-postgresql-api": {
          chart: "kore-postgresql-api",
          digest: "sha256:composition",
          version: pins.composition,
        },
        "kore-app": {
          chart: "kore-app",
          digest: "sha256:app",
          version: pins.unrelated,
        },
      },
    }),
  );
  await writeText(
    paths.catalogVersions,
    JSON.stringify({
      components: {
        "cloudnative-pg": pins.cloudnativePg,
        openbao: pins.openbaoChart,
      },
      images: { openbao: pins.openbaoImage },
    }),
  );
  await writeText(
    paths.openbaoValues,
    JSON.stringify({ server: { image: { tag: pins.openbaoValues } } }),
  );
  await writeText(
    paths.openbaoMirrorValues,
    JSON.stringify({ server: { image: { tag: pins.openbaoMirror } } }),
  );
  await writeText(paths.k3sDefaults, `k3s_version: ${pins.k3s}\n`);
}

async function stage(change: Partial<Pins>): Promise<void> {
  await writeRelease("before", PINS);
  await writeRelease("after", { ...PINS, ...change });
}

async function gateOptions(
  steps: string[],
  backup: OnDemandBackup,
  features: Record<string, boolean> = environment.features,
  restorable: (subject: string) => RestorableCheck = stale,
): Promise<RolloutBackupOptions> {
  return {
    environment: { features },
    before: await readReleaseFiles(releasePaths("before")),
    after: await readReleaseFiles(releasePaths("after")),
    databases: ["app"],
    restorable,
    takeOnDemandBackup: async (subject): Promise<OnDemandBackup> => {
      steps.push(`backup ${subject}`);
      return backup;
    },
  };
}

test.each(CHANGES)(
  "a rollout that changes %s takes the on-demand backup of every stale subject first, then applies",
  async (_label, change) => {
    await stage(change);
    const steps: string[] = [];

    await guardRollout(await gateOptions(steps, { ok: true }), async () => {
      steps.push("apply");
    });

    expect(steps).toEqual([
      "backup app",
      `backup ${openbaoSnapshotSubject}`,
      "apply",
    ]);
  },
);

test.each(CHANGES)(
  "a failed on-demand backup refuses a rollout that changes %s before any cluster change",
  async (_label, change) => {
    await stage(change);
    const steps: string[] = [];

    await expect(
      guardRollout(
        await gateOptions(steps, {
          ok: false,
          reason: "the target is unreachable",
        }),
        async () => {
          steps.push("apply");
        },
      ),
    ).rejects.toThrow(
      /no backup of app is under 24 hours old.*the target is unreachable. Fix that backup, then rerun the rollout/s,
    );
    expect(steps).toEqual(["backup app"]);
  },
);

test("an unrelated change applies with no backup taken", async () => {
  await stage({ unrelated: "0.0.0-ddd444" });
  const steps: string[] = [];

  await guardRollout(await gateOptions(steps, { ok: true }), async () => {
    steps.push("apply");
  });

  expect(steps).toEqual(["apply"]);
});

test("a change to a source applies without a new backup when every subject is restorable", async () => {
  await stage({ k3s: "v1.38.0+k3s1" });
  const steps: string[] = [];

  await guardRollout(
    await gateOptions(steps, { ok: true }, environment.features, () => ({
      restorable: true,
    })),
    async () => {
      steps.push("apply");
    },
  );

  expect(steps).toEqual(["apply"]);
});

test("with database-backups off a change to a source applies unchanged, with no backup", async () => {
  await stage({ openbaoChart: "0.31.0" });
  const steps: string[] = [];

  await guardRollout(
    await gateOptions(
      steps,
      { ok: false, reason: "unused" },
      {
        "database-backups": false,
      },
    ),
    async () => {
      steps.push("apply");
    },
  );

  expect(steps).toEqual(["apply"]);
});
