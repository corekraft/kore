import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { weeklyDrillDepsOf } from "./backup-drill-wiring.js";
import {
  canaryDrillDeps,
  outsidePrefixRefusal,
} from "./backup-drill-adapters.js";
import { drillEvidenceStore } from "./backup-drill-evidence-store.js";
import { fakeRunner, fakeRepository } from "./cluster-support.js";

vi.mock("./backup-drill-adapters.js", () => ({
  canaryDrillDeps: vi.fn(() => ({ canary: true })),
  outsidePrefixRefusal: vi.fn(() => async () => {}),
}));
vi.mock("./backup-drill-evidence-store.js", () => ({
  drillEvidenceStore: vi.fn(() => ({ append: vi.fn(), read: vi.fn() })),
}));

const SECRET = "SECRETVALUEDONOTPRINT";
const KEY_ID = "AKIDVALUEDONOTPRINT";
const CREDENTIALS_FILE = `AWS_ACCESS_KEY_ID=${KEY_ID}\nAWS_SECRET_ACCESS_KEY=${SECRET}\n`;
const ENV = {
  KORE_DRILL_IDENTITY_PATH: "/var/lib/kore-drill/identity.txt",
  KORE_BACKUP_ENDPOINT: "https://s3.example.test",
  KORE_BACKUP_REGION: "eu-west-1",
  KORE_BACKUP_PATH_STYLE: "true",
};

function options(
  overrides: Partial<Parameters<typeof weeklyDrillDepsOf>[0]> = {},
) {
  const { runner, run } = fakeRunner((_command, args) =>
    args.includes("jsonpath={.status.currentPrimary}") ? "canary-db-1\n" : "",
  );
  const repository = fakeRepository({
    features: { "database-backups": true },
  }) as Repository;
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

test("builds the canary deps on the current primary of the backup-canary database", async () => {
  const { readFile, options: base } = options();

  await weeklyDrillDepsOf({ ...base, readFile });

  expect(canaryDrillDeps).toHaveBeenCalledWith(
    expect.objectContaining({
      identity: ENV.KORE_DRILL_IDENTITY_PATH,
      scratch: "canary_drill",
      table: "canary_rows",
      server: expect.objectContaining({
        cell: {
          namespace: "backup-canary",
          cluster: "canary-db",
          primary: "canary-db-1",
        },
      }),
    }),
  );
  expect(drillEvidenceStore).toHaveBeenCalledWith(
    "/repo/.kore/exports/vps/drill-evidence.jsonl",
  );
});
