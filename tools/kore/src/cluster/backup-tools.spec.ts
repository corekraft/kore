import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { parseDumpHeader } from "./backup-header.js";
import { dumpDatabase, encryptDump, readPassword } from "./backup-tools.js";
import { ageArguments } from "./export.js";
import { fakeRunner } from "./cluster-support.js";

vi.mock("./backup-header.js");
vi.mock("./export.js");
vi.mock("node:fs/promises");

const DUMP = "-- Dumped from database version 17.5\nCREATE TABLE t (id int);\n";
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const RECIPIENTS = ["age1vps", "age1recovery"];
const HEADER = { postgresMajor: 17, dumpVersion: "18.1" };

beforeEach(() => {
  vi.mocked(parseDumpHeader).mockReturnValue(HEADER);
  vi.mocked(ageArguments).mockReturnValue([
    "--armor",
    "--recipient",
    "age1vps",
  ]);
});

test("the dump is plain pg_dump of the database, never prompting for a password, and its header is read", async () => {
  const { runner, run } = fakeRunner(() => DUMP);
  await expect(dumpDatabase(runner, "app")).resolves.toEqual({
    plaintext: DUMP,
    header: HEADER,
  });
  expect(run).toHaveBeenCalledWith(
    "pg_dump",
    ["--format=plain", "--no-password", "--dbname=app"],
    { capture: true },
  );
  expect(parseDumpHeader).toHaveBeenCalledWith(DUMP);
});

test("a dump whose header is refused is not returned, so nothing reaches encryption", async () => {
  vi.mocked(parseDumpHeader).mockImplementation(() => {
    throw new Error("no version line");
  });
  const { runner } = fakeRunner(() => "not a dump");
  await expect(dumpDatabase(runner, "app")).rejects.toThrow("no version line");
});

test("the plaintext is encrypted by age to the recipients the export arguments name, and only the ciphertext comes back", async () => {
  const { runner, run } = fakeRunner(() => CIPHER);
  await expect(encryptDump(runner, RECIPIENTS, DUMP)).resolves.toBe(CIPHER);
  expect(ageArguments).toHaveBeenCalledWith(RECIPIENTS);
  expect(run).toHaveBeenCalledWith(
    "age",
    ["--armor", "--recipient", "age1vps"],
    {
      capture: true,
      input: DUMP,
    },
  );
});

const CONNECTION = {
  host: "pg-main-dump.golden-path--vps.svc",
  user: "app_backup",
  password: "the-cluster-password",
};

test("a dump with its own connection runs pg_dump with the connection in that one child's environment, and nothing else changes", async () => {
  const { runner, run } = fakeRunner(() => DUMP);
  await expect(dumpDatabase(runner, "app", CONNECTION)).resolves.toEqual({
    plaintext: DUMP,
    header: HEADER,
  });
  expect(run).toHaveBeenCalledWith(
    "pg_dump",
    ["--format=plain", "--no-password", "--dbname=app"],
    {
      capture: true,
      env: expect.objectContaining({
        PGHOST: "pg-main-dump.golden-path--vps.svc",
        PGUSER: "app_backup",
        PGPASSWORD: "the-cluster-password",
      }),
    },
  );
});

test("the connection's password is passed to pg_dump only through its environment, never in the arguments it is logged with", async () => {
  const { runner, run } = fakeRunner(() => DUMP);
  await dumpDatabase(runner, "app", CONNECTION);
  const [command, args] = run.mock.calls[0] ?? [];
  expect(command).toBe("pg_dump");
  expect(JSON.stringify(args)).not.toContain("the-cluster-password");
  expect(process.env["PGPASSWORD"]).not.toBe("the-cluster-password");
  expect(process.env["PGHOST"]).not.toBe("pg-main-dump.golden-path--vps.svc");
  expect(process.env["PGUSER"]).not.toBe("app_backup");
});

test("the password of a cluster is the whole content of the file named by the cluster in the password directory", async () => {
  vi.mocked(readFile).mockResolvedValue("the-cluster-password");
  await expect(readPassword("/run/kore/passwords", "pg-main")).resolves.toBe(
    "the-cluster-password",
  );
  expect(readFile).toHaveBeenCalledWith("/run/kore/passwords/pg-main", "utf8");
});

test("a missing or unreadable password file is refused by its cluster, naming the Secret key to mount as that file", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error("ENOENT: no such file or directory"), {
      code: "ENOENT",
    }),
  );
  await expect(readPassword("/run/kore/passwords", "pg-main")).rejects.toThrow(
    "mount the password key of Secret pg-main-backup as the file pg-main",
  );
});

test("an empty password file is refused by its cluster, since pg_dump would have no password to send", async () => {
  vi.mocked(readFile).mockResolvedValue("");
  await expect(readPassword("/run/kore/passwords", "pg-main")).rejects.toThrow(
    "password file for pg-main is empty",
  );
});
