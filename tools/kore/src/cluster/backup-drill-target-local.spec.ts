import { expect, test } from "vitest";
import { localDrillTarget } from "./backup-drill-target.js";
import { commandLines, fakeRunner } from "./cluster-support.js";

const BIN = "/usr/lib/postgresql/17/bin";
const PLAINTEXT = "CREATE TABLE canary_rows (id int, label text);";
const CONNECTION_FLAGS = [
  "--host",
  "-h",
  "--port",
  "-p",
  "--username",
  "-U",
  "--password",
  "-W",
];

function scripted(
  reply: (command: string, args: readonly string[]) => string = () => "",
) {
  const { runner, run } = fakeRunner(reply);
  return { target: localDrillTarget(runner, BIN), run };
}

test("names the local server as the target", () => {
  const { target } = scripted();

  expect(target.name).toBe("the local server");
});

test("answers the PostgreSQL major of the local server from its version number", async () => {
  const { target } = scripted((_command, args) =>
    args.includes("SHOW server_version_num") ? "170004\n" : "",
  );

  await expect(target.serverMajor()).resolves.toBe(17);
});

test("refuses a version that is not a number, naming the local server and decrypting nothing", async () => {
  const { target } = scripted();

  await expect(target.serverMajor()).rejects.toThrow(
    "could not read the PostgreSQL major of the local server",
  );
});

test("runs every command from the PostgreSQL binaries it is given, and never kubectl", async () => {
  const { target, run } = scripted((_command, args) =>
    args.includes("SHOW server_version_num") ? "170004\n" : "",
  );

  await target.serverMajor();
  await target.psql("canary_drill", "SELECT id, label FROM canary_rows");
  await target.loadDump("canary_drill", PLAINTEXT);
  await target.dropDatabase("canary_drill");

  for (const [command] of run.mock.calls) {
    expect(command.startsWith(`${BIN}/`)).toBe(true);
  }
  expect(commandLines(run).join("\n")).not.toContain("kubectl");
});

test("uses the bare command names when no binary directory is given", async () => {
  const { runner, run } = fakeRunner();
  const target = localDrillTarget(runner);

  await target.loadDump("canary_drill", PLAINTEXT);
  await target.dropDatabase("canary_drill");

  expect(run.mock.calls.map(([command]) => command)).toEqual([
    "createdb",
    "psql",
    "dropdb",
  ]);
});

test("connects through the environment's PGHOST, PGUSER and PGDATABASE, with no host, port, user or password flag", async () => {
  const { target, run } = scripted((_command, args) =>
    args.includes("SHOW server_version_num") ? "170004\n" : "",
  );

  await target.serverMajor();
  await target.psql("canary_drill", "SELECT 1");
  await target.loadDump("canary_drill", PLAINTEXT);
  await target.dropDatabase("canary_drill");

  for (const [, args, options] of run.mock.calls) {
    expect(args.filter((arg) => CONNECTION_FLAGS.includes(arg))).toEqual([]);
    expect(options?.env).toBeUndefined();
  }
});

test("creates the new database, then streams the dump to psql, which stops at the first error", async () => {
  const { target, run } = scripted();

  await target.loadDump("canary_drill", PLAINTEXT);

  expect(run.mock.calls[0]).toEqual([
    `${BIN}/createdb`,
    ["canary_drill"],
    { capture: true },
  ]);
  expect(run.mock.calls[1]?.[1]).toEqual(
    expect.arrayContaining([
      "--dbname",
      "canary_drill",
      "ON_ERROR_STOP=1",
      "--single-transaction",
      "--file",
      "-",
    ]),
  );
  expect(run.mock.calls[1]?.[2]).toEqual(
    expect.objectContaining({ input: PLAINTEXT }),
  );
});

test("drops the new database and names the local server when the load fails", async () => {
  const { target, run } = scripted((_command, args) => {
    if (args.includes("--file")) {
      throw new Error("psql: syntax error");
    }
    return "";
  });

  await expect(target.loadDump("canary_drill", PLAINTEXT)).rejects.toThrow(
    'the load into scratch database "canary_drill" in the local server failed: psql: syntax error',
  );

  expect(run.mock.calls.at(-1)?.[0]).toBe(`${BIN}/dropdb`);
  expect(run.mock.calls.at(-1)?.[1]).toEqual(["canary_drill"]);
});

test("names the dropdb command to run by hand when the local drop also fails", async () => {
  const { target } = scripted((command, args) => {
    if (args.includes("--file")) {
      throw new Error("psql: syntax error");
    }
    if (command === `${BIN}/dropdb`) {
      throw new Error("database is being accessed");
    }
    return "";
  });

  await expect(target.loadDump("canary_drill", PLAINTEXT)).rejects.toThrow(
    "dropdb canary_drill",
  );
});
