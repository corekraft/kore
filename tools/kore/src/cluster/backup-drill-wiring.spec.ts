import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import {
  canaryDrillDeps,
  outsidePrefixRefusal,
} from "./backup-drill-adapters.js";
import { drillEvidenceStore } from "./backup-drill-evidence-store.js";
import { clusterDrillTarget, localDrillTarget } from "./backup-drill-target.js";
import { weeklyDrillDepsOf } from "./backup-drill-wiring.js";
import { fakeRepository, fakeRunner } from "./cluster-support.js";

vi.mock("./backup-drill-adapters.js", () => ({
  canaryDrillDeps: vi.fn(() => ({ canary: true })),
  outsidePrefixRefusal: vi.fn(() => async () => {}),
}));
vi.mock("./backup-drill-evidence-store.js", () => ({
  drillEvidenceStore: vi.fn(() => ({ append: vi.fn(), read: vi.fn() })),
}));
vi.mock("./backup-drill-target.js", () => ({
  clusterDrillTarget: vi.fn(() => ({ kind: "cluster" })),
  localDrillTarget: vi.fn(() => ({ kind: "local" })),
}));

const SECRET = "SECRETVALUEDONOTPRINT";
const KEY_ID = "AKIDVALUEDONOTPRINT";
const CREDENTIALS_FILE = `AWS_ACCESS_KEY_ID=${KEY_ID}\nAWS_SECRET_ACCESS_KEY=${SECRET}\n`;
const DEFAULT_CREDENTIAL_PATH = "/var/lib/kore-drill/s3-read.env";
const ENV = {
  PGHOST: "/run/kore-weekly-drill",
  KORE_DRILL_IDENTITY_PATH: "/var/lib/kore-drill/identity.txt",
  KORE_BACKUP_ENDPOINT: "https://s3.example.test",
  KORE_BACKUP_REGION: "eu-west-1",
  KORE_BACKUP_PATH_STYLE: "true",
};

function withBackupTarget(repository: Repository, bucket: string): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      backup: {
        target: {
          endpoint: "https://s3.example.test",
          bucket,
          region: "auto",
          pathStyle: true,
          kind: "off-host",
          credentials: { secret: "backup-write" },
        },
        retention: { daily: 14 },
        schedule: "03:30",
      },
    },
  } as Repository;
}

function options(
  overrides: Partial<Parameters<typeof weeklyDrillDepsOf>[0]> = {},
) {
  const { runner, run } = fakeRunner((_command, args) =>
    args.includes("jsonpath={.status.currentPrimary}") ? "canary-db-1\n" : "",
  );
  const repository = withBackupTarget(
    fakeRepository({ features: { "database-backups": true } }),
    "kore-backups",
  );
  const log = vi.fn();
  const readFile = vi.fn(async () => CREDENTIALS_FILE);
  return {
    run,
    log,
    readFile,
    options: {
      environment: "vps",
      env: ENV,
      runner,
      load: async () => repository,
      log,
      readFile,
      ...overrides,
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(canaryDrillDeps).mockReturnValue({} as never);
  vi.mocked(outsidePrefixRefusal).mockReturnValue(async () => {});
  vi.mocked(clusterDrillTarget).mockReturnValue({ kind: "cluster" } as never);
  vi.mocked(localDrillTarget).mockReturnValue({ kind: "local" } as never);
});

test("uses the local target, with no kubectl call and no cluster lookup, when PGHOST is set", async () => {
  const {
    run,
    readFile,
    options: base,
  } = options({
    env: {
      ...ENV,
      PGHOST: "/run/kore-weekly-drill",
      KORE_DRILL_PG_BIN: "/usr/lib/postgresql/17/bin",
    },
  });

  await weeklyDrillDepsOf({ ...base, readFile });

  expect(run).not.toHaveBeenCalled();
  expect(clusterDrillTarget).not.toHaveBeenCalled();
  expect(localDrillTarget).toHaveBeenCalledWith(
    expect.anything(),
    "/usr/lib/postgresql/17/bin",
  );
  expect(canaryDrillDeps).toHaveBeenCalledWith(
    expect.objectContaining({ server: { target: { kind: "local" } } }),
  );
});

test.each([
  ["is not set", undefined],
  ["is empty", ""],
])(
  "refuses to start when PGHOST %s, naming the variable, reading no credential and calling no cluster",
  async (_, pghost) => {
    const {
      run,
      readFile,
      options: base,
    } = options({
      env: { ...ENV, PGHOST: pghost },
    });

    const error = await weeklyDrillDepsOf({ ...base, readFile }).then(
      () => undefined,
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toEqual(
      expect.objectContaining({
        message: expect.stringContaining("PGHOST"),
      }),
    );
    expect(readFile).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(clusterDrillTarget).not.toHaveBeenCalled();
    expect(localDrillTarget).not.toHaveBeenCalled();
  },
);

test("builds no target while database-backups is off, even when PGHOST is set", async () => {
  const { run, options: base } = options({
    env: { ...ENV, PGHOST: "/run/kore-weekly-drill" },
    load: async () =>
      fakeRepository({ features: { "database-backups": false } }) as Repository,
  });

  await expect(weeklyDrillDepsOf(base)).resolves.toBeUndefined();
  expect(localDrillTarget).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("builds no drill dependency while database-backups is off, reading no credential and running no command", async () => {
  const {
    run,
    readFile,
    options: base,
  } = options({
    load: async () =>
      fakeRepository({ features: { "database-backups": false } }) as Repository,
  });

  await expect(
    weeklyDrillDepsOf({ ...base, readFile }),
  ).resolves.toBeUndefined();
  expect(readFile).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("prints only that the credential file is present, never a value", async () => {
  const { log, readFile, options: base } = options();

  await weeklyDrillDepsOf({ ...base, log, readFile });

  expect(log).toHaveBeenCalledWith("credential present: yes");
  expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
  expect(JSON.stringify(log.mock.calls)).not.toContain(KEY_ID);
});

test("refuses a credential file with no secret key, naming the key and never a value", async () => {
  const { log, options: base } = options();

  const error = await weeklyDrillDepsOf({
    ...base,
    log,
    readFile: async () => `AWS_ACCESS_KEY_ID=${KEY_ID}\n`,
  }).catch((caught: Error) => caught);

  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toContain("AWS_SECRET_ACCESS_KEY");
  expect((error as Error).message).not.toContain(KEY_ID);
  expect(log).toHaveBeenCalledWith("credential present: no");
});

test.each([
  [
    "the path KORE_DRILL_S3_ENV_PATH names",
    "/run/drill/s3.env",
    "/run/drill/s3.env",
  ],
  [
    "the root-only default path when KORE_DRILL_S3_ENV_PATH is not set",
    undefined,
    DEFAULT_CREDENTIAL_PATH,
  ],
])("reads the credential from %s", async (_, configured, path) => {
  const { readFile, options: base } = options({
    env: { ...ENV, KORE_DRILL_S3_ENV_PATH: configured },
  });

  await weeklyDrillDepsOf({ ...base, readFile });

  expect(readFile).toHaveBeenCalledWith(path);
});

test("names the credential path and its error code, and prints no value, when the file cannot be read", async () => {
  const { log, options: base } = options();
  const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });

  const error = await weeklyDrillDepsOf({
    ...base,
    log,
    readFile: async () => {
      throw missing;
    },
  }).catch((caught: Error) => caught);

  expect((error as Error).message).toContain(DEFAULT_CREDENTIAL_PATH);
  expect((error as Error).message).toContain("ENOENT");
  expect(log).toHaveBeenCalledWith("credential present: no");
});

test("refuses when KORE_DRILL_IDENTITY_PATH is not set, naming the variable", async () => {
  const { options: base } = options({
    env: { ...ENV, KORE_DRILL_IDENTITY_PATH: undefined },
  });

  await expect(weeklyDrillDepsOf(base)).rejects.toThrow(
    "KORE_DRILL_IDENTITY_PATH is not set",
  );
});

test("builds the canary deps on the local server, with the scratch database and table, and no cluster lookup", async () => {
  const { run, readFile, options: base } = options();

  await weeklyDrillDepsOf({ ...base, readFile });

  expect(run).not.toHaveBeenCalled();
  expect(clusterDrillTarget).not.toHaveBeenCalled();
  expect(canaryDrillDeps).toHaveBeenCalledWith(
    expect.objectContaining({
      identity: ENV.KORE_DRILL_IDENTITY_PATH,
      scratch: "canary_drill",
      table: "canary_rows",
      server: { target: { kind: "local" } },
    }),
  );
  expect(drillEvidenceStore).toHaveBeenCalledWith(
    "/repo/.kore/exports/vps/drill-evidence.jsonl",
  );
});

test("gives the drill the outside-prefix refusal, built on the canary storage target", async () => {
  const refusal = vi.fn(async () => {});
  vi.mocked(outsidePrefixRefusal).mockReturnValue(refusal);
  const { readFile, options: base } = options();

  const deps = await weeklyDrillDepsOf({ ...base, readFile });

  expect(outsidePrefixRefusal).toHaveBeenCalledWith(
    expect.objectContaining({
      target: expect.objectContaining({ bucket: "kore-backups" }),
    }),
    "vps",
  );
  expect(deps?.refuseOutsidePrefix).toBe(refusal);
});

test("reads the drill canary from the bucket of the environment's own backup target, so the nonprod drill reads kore-backups-nonprod", async () => {
  const { readFile, options: base } = options();
  const nonprod = withBackupTarget(
    fakeRepository({ features: { "database-backups": true } }),
    "kore-backups-nonprod",
  );

  await weeklyDrillDepsOf({
    ...base,
    environment: "nonprod",
    load: async () => nonprod,
    readFile,
  });

  expect(outsidePrefixRefusal).toHaveBeenCalledWith(
    expect.objectContaining({
      target: expect.objectContaining({ bucket: "kore-backups-nonprod" }),
    }),
    "nonprod",
  );
});

test("refuses a drill with database-backups on and no backup.target, naming the overlay fix and reading nothing", async () => {
  const { readFile, options: base } = options();
  await expect(
    weeklyDrillDepsOf({
      ...base,
      readFile,
      load: async () =>
        fakeRepository({
          features: { "database-backups": true },
        }) as Repository,
    }),
  ).rejects.toThrow(
    "no backup.target is declared for vps, so the weekly drill has no bucket to read; declare backup.target in the vps overlay, and nothing was read",
  );
  expect(readFile).not.toHaveBeenCalled();
});
