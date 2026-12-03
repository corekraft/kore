import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { execArgs } from "./export-cluster.js";
import { REPLACE_SCHEMA, tableCount } from "./restore.js";
import {
  databaseState,
  loadDump,
  serverMajor,
  type ServerCell,
} from "./restore-target-server.js";

vi.mock("./export-cluster.js", () => ({ execArgs: vi.fn() }));
vi.mock("./restore.js", async (importOriginal) => ({
  ...(await importOriginal()),
  tableCount: vi.fn(),
}));

const CELL: ServerCell = {
  namespace: "golden-path",
  primary: "pg-main-1",
  cluster: "pg-main",
};
const REPOSITORY = {
  root: "/repo",
  environment: { name: "vps", kubeContext: "kore-vps" },
} as unknown as Repository;
const SCRATCH = "app_drill";
const CREATE_SQL = 'CREATE DATABASE "app_drill"';
const DROP_SQL = 'DROP DATABASE "app_drill"';

interface Failures {
  create?: Error;
  load?: Error;
  drop?: Error;
}

function runnerFailingAt(failures: Failures) {
  const run = vi.fn(
    async (
      _command: string,
      args: readonly string[],
      _options?: { input?: string },
    ) => {
      if (failures.create && args.includes(CREATE_SQL)) {
        throw failures.create;
      }
      if (failures.drop && args.includes(DROP_SQL)) {
        throw failures.drop;
      }
      if (failures.load && args.includes("--single-transaction")) {
        throw failures.load;
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  );
  return { run, runner: { run } as unknown as Runner };
}

beforeEach(() => {
  vi.mocked(execArgs).mockImplementation(
    (_repository, _namespace, _primary, options, command) => [
      ...(options.stdin ? ["-i"] : []),
      ...command,
    ],
  );
});

function runnerAnswering(stdout: string) {
  const run = vi.fn(
    async (
      _command: string,
      _args: readonly string[],
      _options?: { input?: string },
    ) => ({ stdout, stderr: "", code: 0 }),
  );
  return { run, runner: { run } as unknown as Runner };
}

function psqlOf(args: readonly string[]) {
  return {
    database: args[args.indexOf("--dbname") + 1],
    sql: args[args.indexOf("--command") + 1],
  };
}

test("the server's major is read from server_version_num, so 170004 is PostgreSQL 17", async () => {
  const { run, runner } = runnerAnswering("170004\n");
  expect(await serverMajor(REPOSITORY, runner, CELL)).toBe(17);
  expect(psqlOf(run.mock.calls[0]![1])).toEqual({
    database: "postgres",
    sql: "SHOW server_version_num",
  });
});

test("a server version that is not a number is refused, and nothing is decrypted", async () => {
  const { runner } = runnerAnswering("not a version");
  await expect(serverMajor(REPOSITORY, runner, CELL)).rejects.toThrow(
    'could not read the PostgreSQL major of pg-main: "not a version"; nothing was decrypted. Check that the primary is ready (kore platform status shows it), then rerun kore data restore',
  );
});

test("a database the server does not hold reports no tables, and nothing is counted", async () => {
  const { run, runner } = runnerAnswering("0\n");
  expect(await databaseState(REPOSITORY, runner, CELL, "app_drill")).toEqual({
    exists: false,
    tables: 0,
  });
  expect(psqlOf(run.mock.calls[0]![1])).toEqual({
    database: "postgres",
    sql: "SELECT count(*) FROM pg_database WHERE datname = 'app_drill'",
  });
  expect(tableCount).not.toHaveBeenCalled();
});

test("a database the server holds reports how many tables it has", async () => {
  const { runner } = runnerAnswering("1\n");
  vi.mocked(tableCount).mockResolvedValue(3);
  expect(await databaseState(REPOSITORY, runner, CELL, "app")).toEqual({
    exists: true,
    tables: 3,
  });
  expect(tableCount).toHaveBeenCalledWith(REPOSITORY, runner, CELL, "app");
});

test("a load into a scratch database creates it first, then streams the plaintext into it on stdin", async () => {
  const { run, runner } = runnerAnswering("");
  await loadDump(REPOSITORY, runner, CELL, "app_drill", {
    create: true,
    replace: false,
    plaintext: "CREATE TABLE t (id int);\n",
  });

  expect(run).toHaveBeenCalledTimes(2);
  expect(psqlOf(run.mock.calls[0]![1])).toEqual({
    database: "postgres",
    sql: 'CREATE DATABASE "app_drill"',
  });
  expect(run.mock.calls[1]![1]).toContain("--single-transaction");
  expect(run.mock.calls[1]![1]).toContain("app_drill");
  expect(run.mock.calls[1]![2]).toEqual({
    capture: true,
    input: "CREATE TABLE t (id int);\n",
  });
});

test("a load that fails after CREATE DATABASE drops the scratch database this run created, then rethrows saying so", async () => {
  const failure = new Error('ERROR:  syntax error at or near "CRETE"');
  const { run, runner } = runnerFailingAt({ load: failure });
  const error = await loadDump(REPOSITORY, runner, CELL, SCRATCH, {
    create: true,
    replace: false,
    plaintext: "CRETE TABLE t (id int);\n",
  }).then(
    () => undefined,
    (caught: unknown) => caught,
  );

  expect(error).toEqual(
    new Error(
      'the load into scratch database "app_drill" in pg-main failed: ERROR:  syntax error at or near "CRETE". The scratch database was removed, so rerun the same command',
    ),
  );
  expect((error as Error).cause).toBe(failure);
  expect(run).toHaveBeenCalledTimes(3);
  expect(psqlOf(run.mock.calls[2]![1])).toEqual({
    database: "postgres",
    sql: DROP_SQL,
  });
});

test("a scratch database that cannot be dropped after a failed load is named, with the command that drops it", async () => {
  const { runner } = runnerFailingAt({
    load: new Error("ERROR:  syntax error"),
    drop: new Error('database "app_drill" is being accessed by other users'),
  });
  await expect(
    loadDump(REPOSITORY, runner, CELL, SCRATCH, {
      create: true,
      replace: false,
      plaintext: "CRETE TABLE t (id int);\n",
    }),
  ).rejects.toThrow(
    `the load into scratch database "app_drill" in pg-main failed: ERROR:  syntax error. The scratch database could not be removed (database "app_drill" is being accessed by other users); drop it with kubectl --context kore-vps --namespace golden-path exec pg-main-1 --container=postgres -- psql --dbname postgres --command 'DROP DATABASE "app_drill"', then rerun the same command`,
  );
});

test("a failed load into a database that existed before is rethrown as it was, and that database is never dropped", async () => {
  const failure = new Error("ERROR:  syntax error");
  const { run, runner } = runnerFailingAt({ load: failure });
  await expect(
    loadDump(REPOSITORY, runner, CELL, "app", {
      create: false,
      replace: true,
      plaintext: "CRETE TABLE t (id int);\n",
    }),
  ).rejects.toBe(failure);

  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls.some((call) => call[1].includes(DROP_SQL))).toBe(false);
});

test("a CREATE DATABASE that fails drops nothing, because this run did not create the database", async () => {
  const failure = new Error('database "app_drill" already exists');
  const { run, runner } = runnerFailingAt({ create: failure });
  await expect(
    loadDump(REPOSITORY, runner, CELL, SCRATCH, {
      create: true,
      replace: false,
      plaintext: "CREATE TABLE t (id int);\n",
    }),
  ).rejects.toBe(failure);

  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls.some((call) => call[1].includes(DROP_SQL))).toBe(false);
});

test("a load into a database that holds tables replaces its schema first, and creates nothing", async () => {
  const { run, runner } = runnerAnswering("");
  await loadDump(REPOSITORY, runner, CELL, "app", {
    create: false,
    replace: true,
    plaintext: "CREATE TABLE t (id int);\n",
  });
  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls[0]![2]).toEqual({
    capture: true,
    input: `${REPLACE_SCHEMA}CREATE TABLE t (id int);\n`,
  });
});
