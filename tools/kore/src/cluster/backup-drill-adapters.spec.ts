import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fakeRunner } from "./cluster-support.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import type { DrillTarget } from "./backup-drill-target.js";
import {
  canaryDrillDeps,
  canaryObjects,
  scratchRestore,
  ageDecrypt,
  outsidePrefixRefusal,
  type CanaryDrillOptions,
} from "./backup-drill-adapters.js";
import { RestoreFailedError } from "./backup-drill-check.js";

vi.mock("./backup-s3-admin.js", () => ({ s3ObjectAdmin: vi.fn() }));

const target = {
  name: "canary-db",
  serverMajor: vi.fn<DrillTarget["serverMajor"]>(),
  psql: vi.fn<DrillTarget["psql"]>(),
  loadDump: vi.fn<DrillTarget["loadDump"]>(),
  dropDatabase: vi.fn<DrillTarget["dropDatabase"]>(),
};
const IDENTITY = "/var/lib/kore-drill/identity.txt";
const ARMORED = "-----BEGIN AGE ENCRYPTED FILE-----";
const SCRATCH = "drill_scratch";
const TABLE = "canary_rows";
const STORAGE = {
  target: {
    endpoint: "https://s3.example.test",
    bucket: "kore-canary",
    region: "eu-west-1",
    pathStyle: true,
  },
  credentials: { accessKeyId: "AKIDCANARY", secretAccessKey: "not-a-secret" },
};

function drillOptions(
  overrides: Partial<CanaryDrillOptions> = {},
): CanaryDrillOptions {
  return {
    storage: STORAGE,
    runner: fakeRunner().runner,
    server: { target },
    identity: IDENTITY,
    scratch: SCRATCH,
    table: TABLE,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  target.serverMajor.mockResolvedValue(17);
  target.psql.mockResolvedValue("");
  target.loadDump.mockResolvedValue(undefined);
  target.dropDatabase.mockResolvedValue(undefined);
});

test("decrypts the armored backup with the drill identity path and returns the plaintext", async () => {
  const { runner, run } = fakeRunner(() => "CREATE TABLE canary_rows;\n");

  const plaintext = await ageDecrypt(runner, IDENTITY)(ARMORED);

  expect(plaintext).toBe("CREATE TABLE canary_rows;\n");
  expect(run).toHaveBeenCalledWith(
    "age",
    ["--decrypt", "--identity", IDENTITY],
    expect.objectContaining({ input: ARMORED }),
  );
});

test("names the drill identity path when age cannot decrypt the backup", async () => {
  const runner = {
    run: vi.fn(async () => {
      throw new Error("no identity matched any of the recipients");
    }),
  } as unknown as Runner;

  await expect(ageDecrypt(runner, IDENTITY)(ARMORED)).rejects.toThrow(
    `the drill-only identity at ${IDENTITY}`,
  );
});

test("reads the canary objects through the storage target and credential it was given", async () => {
  const admin = { list: vi.fn(async () => ["a.sql.age"]), get: vi.fn() };
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    ...admin,
    remove: vi.fn(),
  });

  const objects = canaryObjects(STORAGE);

  expect(s3ObjectAdmin).toHaveBeenCalledWith(STORAGE);
  expect(await objects.list("vps/kore-backup/canary-db/canary/")).toEqual([
    "a.sql.age",
  ]);
  expect(admin.list).toHaveBeenCalledWith("vps/kore-backup/canary-db/canary/");
});

test("loads the canary dump into a new scratch database and returns its rows in id order", async () => {
  target.psql.mockResolvedValueOnce("1|alpha\n2|bravo\n3|charlie\n");

  const restored = await scratchRestore(drillOptions())(
    "CREATE TABLE canary_rows;",
  );

  expect(target.loadDump).toHaveBeenCalledWith(
    SCRATCH,
    "CREATE TABLE canary_rows;",
  );
  expect(restored.rows).toEqual([
    { id: 1, label: "alpha" },
    { id: 2, label: "bravo" },
    { id: 3, label: "charlie" },
  ]);
});

test("reads the audit rows, the append-only trigger and the grant of the restored database from its scratch copy", async () => {
  target.psql
    .mockResolvedValueOnce("1|alpha\n")
    .mockResolvedValueOnce("1|created\n2|approved\n")
    .mockResolvedValueOnce("canary_audit_append_only\n")
    .mockResolvedValueOnce("canary_auditor|SELECT\n");

  const restored = await scratchRestore(drillOptions())(
    "CREATE TABLE canary_rows;",
  );

  expect(restored.audit).toEqual({
    rows: [
      { id: 1, label: "created" },
      { id: 2, label: "approved" },
    ],
    triggers: ["canary_audit_append_only"],
    grants: [{ grantee: "canary_auditor", privilege: "SELECT" }],
  });
  const sql = target.psql.mock.calls.map((call) => call[1]);
  expect(sql[2]).toContain("canary_audit");
  expect(sql[3]).toContain("canary_audit");
});

test("a restored database whose audit table cannot be read is refused as a restore failure that names the table and the trigger it must keep", async () => {
  target.psql
    .mockResolvedValueOnce("1|alpha\n")
    .mockRejectedValueOnce(new Error('relation "canary_audit" does not exist'));

  const failure = await scratchRestore(drillOptions())(
    "CREATE TABLE canary_rows;",
  ).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(RestoreFailedError);
  expect((failure as Error).message).toMatch(
    /reading canary_audit from scratch database drill_scratch failed: relation "canary_audit" does not exist.*append-only trigger.*canary_auditor/,
  );
});

test("drops the scratch database after reading the rows", async () => {
  target.psql.mockResolvedValue("1|alpha");

  await scratchRestore(drillOptions())("CREATE TABLE canary_rows;");

  expect(target.dropDatabase).toHaveBeenCalledWith(SCRATCH);
});

test("keeps the row read failure when the drop after it also fails", async () => {
  target.psql.mockRejectedValueOnce(new Error("relation does not exist"));
  target.dropDatabase.mockRejectedValueOnce(
    new Error("database is being accessed"),
  );

  await expect(
    scratchRestore(drillOptions())("CREATE TABLE canary_rows;"),
  ).rejects.toThrow("relation does not exist");
});

test("drops the scratch database even when the rows cannot be read", async () => {
  target.psql.mockRejectedValueOnce(new Error("relation does not exist"));

  await expect(
    scratchRestore(drillOptions())("CREATE TABLE canary_rows;"),
  ).rejects.toBeInstanceOf(RestoreFailedError);

  expect(target.dropDatabase).toHaveBeenCalledWith(SCRATCH);
});

test("names the scratch database, the drop command and the target when the drop fails", async () => {
  target.psql.mockResolvedValue("1|alpha");
  target.dropDatabase.mockRejectedValueOnce(
    new Error("database is being accessed"),
  );

  await expect(
    scratchRestore(drillOptions())("CREATE TABLE canary_rows;"),
  ).rejects.toThrow(`DROP DATABASE "${SCRATCH}" in canary-db`);
});

test("reports a failed load as a restore failure and reads no rows", async () => {
  target.loadDump.mockRejectedValueOnce(new Error("psql: syntax error"));

  await expect(
    scratchRestore(drillOptions())("CREATE TABLE canary_rows;"),
  ).rejects.toThrow(`loading the canary dump into scratch database ${SCRATCH}`);

  const sql = target.psql.mock.calls.map((call) => call[1]);
  expect(sql.some((statement) => statement.startsWith("SELECT"))).toBe(false);
});

test("refuses a scratch or table name that is not a plain name before it touches the server", () => {
  expect(() =>
    canaryDrillDeps(drillOptions({ scratch: 'x"; DROP DATABASE canary' })),
  ).toThrow(`the scratch name 'x"; DROP DATABASE canary' is not a plain name`);
  expect(() => canaryDrillDeps(drillOptions({ table: "Canary-Rows" }))).toThrow(
    `the table name 'Canary-Rows' is not a plain name`,
  );
  expect(target.loadDump).not.toHaveBeenCalled();
});

test("answers the PostgreSQL major of the target it was given", async () => {
  target.serverMajor.mockResolvedValue(16);

  const deps = canaryDrillDeps(drillOptions());

  expect(await deps.serverMajor()).toBe(16);
  expect(target.serverMajor).toHaveBeenCalled();
});

test("refuses to run the drill when the read credential can read outside the canary prefix", async () => {
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    get: vi.fn(async () => "not a canary object"),
    list: vi.fn(async () => []),
    remove: vi.fn(),
  } as never);

  await expect(outsidePrefixRefusal(STORAGE, "vps")()).rejects.toThrow(
    "the drill S3 read credential can read the object vps/drill-refusal-probe",
  );
});

test("accepts a read outside the canary prefix refused with HTTP 403", async () => {
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    get: vi.fn(async () => {
      throw new Error(
        "reading vps/drill-refusal-probe failed with HTTP 403: AccessDenied",
      );
    }),
    list: vi.fn(async () => {
      throw new Error("listing vps/ failed with HTTP 403: AccessDenied");
    }),
    remove: vi.fn(),
  } as never);

  await expect(outsidePrefixRefusal(STORAGE, "vps")()).resolves.toBeUndefined();
});

test("fails closed and reads nothing when the probe fails with a status other than HTTP 403", async () => {
  const admin = {
    get: vi.fn(async () => {
      throw new Error(
        "reading vps/drill-refusal-probe failed with HTTP 500: InternalError",
      );
    }),
    list: vi.fn(async () => []),
    remove: vi.fn(),
  };
  vi.mocked(s3ObjectAdmin).mockReturnValue(admin as never);

  await expect(outsidePrefixRefusal(STORAGE, "vps")()).rejects.toThrow(
    "the drill could not prove that the read credential is refused for the object vps/drill-refusal-probe: reading vps/drill-refusal-probe failed with HTTP 500: InternalError; the refusal must be an HTTP 403 before the drill reads the canary, so nothing was read",
  );
  expect(admin.list).not.toHaveBeenCalled();
});

test("refuses to run the drill when the read credential can list the vps/ prefix", async () => {
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    get: vi.fn(async () => {
      throw new Error(
        "reading vps/drill-refusal-probe failed with HTTP 403: AccessDenied",
      );
    }),
    list: vi.fn(async () => []),
    remove: vi.fn(),
  } as never);

  await expect(outsidePrefixRefusal(STORAGE, "vps")()).rejects.toThrow(
    "the drill S3 read credential can read the listing of vps/, which is outside the canary prefix",
  );
});
