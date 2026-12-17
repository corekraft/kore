import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { backupProgram } from "./backup-main.js";
import { weeklyDrillDepsOf } from "./backup-drill-wiring.js";
import { fakeRepository, fakeRunner } from "./cluster-support.js";

const evidence = vi.hoisted(() => ({
  append: vi.fn(async () => {}),
  read: vi.fn(async () => []),
}));
vi.mock("./backup-drill-evidence-store.js", () => ({
  drillEvidenceStore: () => evidence,
}));

const NOW = new Date("2026-12-13T05:00:00.000Z");
const SECRET = "SECRETVALUEDONOTPRINT";
const CREDENTIALS = `AWS_ACCESS_KEY_ID=AKIDVALUE\nAWS_SECRET_ACCESS_KEY=${SECRET}\n`;
const RECIPIENT = "age1drill";
const BUCKET = "kore-backups";
const CANARY_PREFIX = "vps/backup-canary/canary-db/canary/";
const OBJECT = `${CANARY_PREFIX}2026-12-13T03-30-00Z.sql.age`;
const CIPHERTEXT = "-----BEGIN AGE ENCRYPTED FILE-----\nsealed\n";
const PLAINTEXT = "CREATE TABLE canary_rows (id int, label text);";
const MANIFEST = {
  version: 1,
  environment: "vps",
  createdAt: "2026-12-13T03:30:00.000Z",
  recipient: RECIPIENT,
  contents: {
    kind: "cnpg-database",
    namespace: "backup-canary",
    cluster: "canary-db",
    database: "canary",
    format: "pg_dump-plain",
  },
  artifact: {
    file: "2026-12-13T03-30-00Z.sql.age",
    sha256: createHash("sha256").update(CIPHERTEXT).digest("hex"),
    bytes: Buffer.byteLength(CIPHERTEXT),
  },
  target: { kind: "off-host" },
  recipients: [RECIPIENT],
  dump: { tool: "pg_dump", version: "16.4", postgresMajor: 16 },
};
const DRILL_ARGV = [
  "--environment",
  "vps",
  "--namespace",
  "backup-canary",
  "--cluster",
  "canary-db",
  "--database",
  "canary",
  "--mode",
  "weekly-restore-drill",
  "--drill-recipient",
  RECIPIENT,
];
const DRILL_ENV = {
  KORE_DRILL_IDENTITY_PATH: "/var/lib/kore-drill/identity.txt",
  KORE_BACKUP_ENDPOINT: "https://s3.example.test",
  KORE_BACKUP_REGION: "eu-west-1",
  KORE_BACKUP_PATH_STYLE: "true",
};

function target(url: string): Response {
  const { pathname, searchParams } = new URL(url);
  if (
    (pathname === `/${BUCKET}` || pathname === `/${BUCKET}/`) &&
    searchParams.get("prefix") === CANARY_PREFIX
  ) {
    return new Response(
      `<ListBucketResult><Contents><Key>${OBJECT}</Key></Contents></ListBucketResult>`,
    );
  }
  if (pathname === `/${BUCKET}/${OBJECT}`) {
    return new Response(CIPHERTEXT);
  }
  if (pathname === `/${BUCKET}/${OBJECT}.manifest.json`) {
    return new Response(JSON.stringify(MANIFEST));
  }
  return new Response("<Error><Code>AccessDenied</Code></Error>", {
    status: 403,
  });
}

function cluster(command: string, args: readonly string[]): string {
  if (command === "age") {
    return PLAINTEXT;
  }
  const line = args.join(" ");
  if (line.includes("jsonpath={.status.currentPrimary}")) {
    return "canary-db-1";
  }
  if (line.includes("SHOW server_version_num")) {
    return "160004";
  }
  if (line.includes("SELECT id, label")) {
    return "1|alpha\n2|bravo\n3|charlie\n";
  }
  return "";
}

const REPOSITORY = fakeRepository({
  features: { "database-backups": true },
}) as Repository;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => target(String(input))),
  );
});

test("the weekly restore drill runs from the entry point with the flag on, refuses an outside read first, and appends one drill evidence line", async () => {
  const { runner, run } = fakeRunner(cluster);
  const log = vi.fn();

  const outcome = await backupProgram({
    argv: DRILL_ARGV,
    env: {},
    runner,
    now: NOW,
    drillDepsFor: (environment) =>
      weeklyDrillDepsOf({
        environment,
        env: DRILL_ENV,
        runner,
        load: async () => REPOSITORY,
        readFile: async () => CREDENTIALS,
        log,
      }),
  });

  expect(outcome).toMatchObject({
    verdict: "passed",
    object: OBJECT,
    outcome: { recorded: true },
  });
  expect(evidence.append).toHaveBeenCalledTimes(1);
  expect(evidence.append).toHaveBeenCalledWith({
    source: "weekly-canary",
    time: NOW.toISOString(),
    database: "canary",
    result: "passed",
  });
  const requested = vi.mocked(fetch).mock.calls.map(([url]) => url as string);
  expect(requested[0]).toContain("drill-refusal-probe");
  expect(run).toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith("credential present: yes");
  expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
});

test("the entry point refuses the weekly drill with the flag off and touches neither the target nor the cluster", async () => {
  const { runner, run } = fakeRunner(cluster);
  const off = fakeRepository({
    features: { "database-backups": false },
  }) as Repository;

  await expect(
    backupProgram({
      argv: DRILL_ARGV,
      env: {},
      runner,
      now: NOW,
      drillDepsFor: (environment) =>
        weeklyDrillDepsOf({
          environment,
          env: DRILL_ENV,
          runner,
          load: async () => off,
          readFile: async () => CREDENTIALS,
          log: vi.fn(),
        }),
    }),
  ).rejects.toThrow("not built yet");
  expect(run).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
