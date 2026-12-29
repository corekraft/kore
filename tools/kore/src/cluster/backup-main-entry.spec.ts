import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { loadRepository, type Repository } from "../config/index.js";
import {
  canaryDrillDeps,
  outsidePrefixRefusal,
} from "./backup-drill-adapters.js";
import { lossWindow, type CanaryCheckDeps } from "./backup-drill-check.js";
import { backupMain } from "./backup-main.js";
import { fakeRepository, fakeRunner } from "./cluster-support.js";

const wiringLoads = vi.hoisted(() => vi.fn());
const drillLoads = vi.hoisted(() => vi.fn());

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  loadRepository: vi.fn(),
}));
vi.mock("./backup-drill-wiring.js", async (importOriginal) => {
  wiringLoads();
  return await importOriginal<typeof import("./backup-drill-wiring.js")>();
});
vi.mock("./backup-drill.js", async (importOriginal) => {
  drillLoads();
  return await importOriginal<typeof import("./backup-drill.js")>();
});
vi.mock("./backup-drill-adapters.js", () => ({
  canaryDrillDeps: vi.fn(),
  outsidePrefixRefusal: vi.fn(),
}));
vi.mock("./backup-run.js");
vi.mock("./backup-s3.js");
vi.mock("./backup-tools.js");

const NOW = new Date("2026-12-10T03:30:00.000Z");
const LOCAL_SOCKET_DIR = "/run/kore-weekly-drill";
const CANARY_KEY = "vps/golden-path/pg-main/app/2026-12-09T03-30-00Z.sql.age";
const OTHER_RECIPIENT = "age1other";
const SECRET = "SECRETVALUEDONOTPRINT";
const KEY_ID = "AKIDVALUEDONOTPRINT";
const NOT_BUILT = "kore-backup --mode weekly-restore-drill is not built yet";

const drillArgv = [
  "--environment",
  "vps",
  "--namespace",
  "golden-path",
  "--cluster",
  "pg-main",
  "--database",
  "app",
  "--mode",
  "weekly-restore-drill",
  "--drill-recipient",
  "age1drill",
];

const backupArgv = [
  "--environment",
  "vps",
  "--namespace",
  "golden-path",
  "--cluster",
  "pg-main",
  "--database",
  "app",
];

let root: string;
let env: NodeJS.ProcessEnv;
let canary: CanaryCheckDeps;

function evidencePath(): string {
  return join(root, ".kore", "exports", "vps", "drill-evidence.jsonl");
}

function repositoryWithFlag(on: boolean): Repository {
  const base = fakeRepository({ features: { "database-backups": on } });
  return {
    ...base,
    root,
    environment: {
      ...base.environment,
      backup: {
        target: {
          endpoint: "https://s3.example.test",
          bucket: "kore-backups",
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

function clusterRunner() {
  return fakeRunner((_command, args) =>
    args.includes("jsonpath={.status.currentPrimary}") ? "canary-db-1\n" : "",
  );
}

beforeEach(async () => {
  vi.resetAllMocks();
  root = await mkdtemp(join(tmpdir(), "drill-entry-"));
  const credentialPath = join(root, "s3-read.env");
  await writeFile(
    credentialPath,
    `AWS_ACCESS_KEY_ID=${KEY_ID}\nAWS_SECRET_ACCESS_KEY=${SECRET}\n`,
  );
  env = {
    KORE_DRILL_IDENTITY_PATH: "/var/lib/kore-drill/identity.txt",
    KORE_DRILL_S3_ENV_PATH: credentialPath,
    KORE_BACKUP_ENDPOINT: "https://s3.example.test",
    KORE_BACKUP_REGION: "eu-west-1",
    KORE_BACKUP_BUCKET: "kore-backups",
    KORE_BACKUP_PATH_STYLE: "true",
    KORE_BACKUP_KIND: "off-host",
    AWS_ACCESS_KEY_ID: "AKIDWRITEONLY",
    AWS_SECRET_ACCESS_KEY: "WRITEONLYVALUE",
  };
  canary = {
    list: vi.fn(async () => []),
    get: vi.fn(),
    serverMajor: vi.fn(),
    decrypt: vi.fn(),
    restore: vi.fn(),
  };
  vi.mocked(canaryDrillDeps).mockReturnValue(canary);
  vi.mocked(outsidePrefixRefusal).mockReturnValue(async () => {});
  vi.mocked(loadRepository).mockResolvedValue(repositoryWithFlag(true));
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

function canaryManifest(): string {
  return JSON.stringify({
    version: 1,
    environment: "vps",
    createdAt: NOW.toISOString(),
    recipient: OTHER_RECIPIENT,
    artifact: { file: CANARY_KEY, sha256: "0".repeat(64), bytes: 1 },
    contents: {
      kind: "cnpg-database",
      namespace: "golden-path",
      cluster: "pg-main",
      database: "app",
      format: "pg_dump-plain",
    },
    target: { kind: "off-host" },
    recipients: [OTHER_RECIPIENT],
    dump: { tool: "pg_dump", version: "16.4", postgresMajor: 16 },
  });
}

test("the weekly drill entry reaches the canary and appends one line of weekly-canary evidence", async () => {
  const { runner, run } = clusterRunner();
  vi.mocked(canary.list).mockResolvedValue([CANARY_KEY]);
  vi.mocked(canary.get).mockResolvedValue(canaryManifest());

  const verdict = await backupMain({
    argv: drillArgv,
    env: { ...env, PGHOST: LOCAL_SOCKET_DIR },
    runner,
    now: NOW,
  });

  expect(canary.list).toHaveBeenCalledWith("vps/golden-path/pg-main/app/");
  expect(verdict).toEqual({
    verdict: "failed",
    reason: expect.stringContaining("does not name the drill-only recipient"),
    lossWindow,
    outcome: {
      recorded: true,
      record: {
        source: "weekly-canary",
        time: NOW.toISOString(),
        database: "app",
        result: "failed",
      },
    },
  });
  expect(run.mock.calls.map(([command]) => command)).not.toContain("kubectl");
  const lines = (await readFile(evidencePath(), "utf8"))
    .split("\n")
    .filter((line) => line !== "");
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0] ?? "")).toEqual({
    source: "weekly-canary",
    time: NOW.toISOString(),
    database: "app",
    result: "failed",
  });
});

test("the weekly drill entry prints only that the credential is present, never its value", async () => {
  const { runner } = clusterRunner();

  await backupMain({
    argv: drillArgv,
    env: { ...env, PGHOST: LOCAL_SOCKET_DIR },
    runner,
    now: NOW,
  });

  expect(console.log).toHaveBeenCalledWith("credential present: yes");
  const printed = JSON.stringify(vi.mocked(console.log).mock.calls);
  expect(printed).not.toContain(SECRET);
  expect(printed).not.toContain(KEY_ID);
});

test("with database-backups off, the weekly drill entry refuses as not built, reads no canary and writes no evidence", async () => {
  vi.mocked(loadRepository).mockResolvedValue(repositoryWithFlag(false));
  const { runner, run } = clusterRunner();

  await expect(
    backupMain({ argv: drillArgv, env, runner, now: NOW }),
  ).rejects.toThrow(NOT_BUILT);
  expect(canary.list).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  await expect(readFile(evidencePath(), "utf8")).rejects.toThrow("ENOENT");
});

test("a backup run and a refused openbao-snapshot run load neither the drill wiring nor the drill", async () => {
  vi.resetModules();
  wiringLoads.mockClear();
  drillLoads.mockClear();
  const fresh = await import("./backup-main.js");
  const { runner } = clusterRunner();

  await fresh.backupMain({ argv: backupArgv, env, runner, now: NOW });
  await expect(
    fresh.backupMain({
      argv: [...backupArgv, "--mode", "openbao-snapshot"],
      env,
      runner,
      now: NOW,
    }),
  ).rejects.toThrow("--openbao-snapshots is required");

  expect(wiringLoads).not.toHaveBeenCalled();
  expect(drillLoads).not.toHaveBeenCalled();
});
