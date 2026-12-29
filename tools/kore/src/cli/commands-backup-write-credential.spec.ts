import { beforeEach, expect, test, vi } from "vitest";
import { writeBackupWriteCredential } from "../security/index.js";
import { backupCommand } from "./commands-backup.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { mutateAction } from "./context.js";

vi.mock("../cluster/index.js");
vi.mock("../security/index.js");
vi.mock("../resolver/index.js");
vi.mock("./context.js");
vi.mock("./output.js");
vi.mock("./commands-backup-ledger.js");

const repository = fakeRepository({
  name: "vps",
  provider: "managed",
  backup: {
    target: {
      endpoint: "https://s3.example.com",
      bucket: "backups",
      region: "auto",
      pathStyle: true,
      kind: "interim",
      credentials: { secret: "backup-write" },
    },
    retention: { daily: 14 },
    schedule: "02:00",
  },
});

beforeEach(() => {
  vi.resetAllMocks();
});

const repositoryWithBackups = {
  ...repository,
  environment: {
    ...repository.environment,
    features: { "database-backups": true },
  },
};

async function write(
  flags: Map<string, string | boolean>,
  fixture: typeof repository = repository,
): Promise<void> {
  const context = fakeContext({
    command: "backup",
    action: "write-credential",
    repository: fixture,
    parsed: { positional: [], flags },
  });
  await backupCommand(context);
  const actions = vi.mocked(mutateAction).mock.calls.at(-1)![1];
  await actions["write-credential"]!(context, sharedRunner);
}

test("write-credential hands on the database that --database names, and none without it", async () => {
  await write(new Map([["database", "flag-service-db"]]));
  await write(new Map());
  expect(
    vi.mocked(writeBackupWriteCredential).mock.calls.map((call) => call[3]),
  ).toEqual(["flag-service-db", undefined]);
});

test("with database-backups on, --database with no name is refused, so the key does not replace the shared one", async () => {
  await expect(
    write(new Map([["database", true]]), repositoryWithBackups),
  ).rejects.toThrow("The command refuses each --database and applied nothing");
  expect(writeBackupWriteCredential).not.toHaveBeenCalled();
});

test("with database-backups off, --database with no name keeps the message of main", async () => {
  await expect(write(new Map([["database", true]]))).rejects.toThrow(
    new Error(
      "--database needs a database name: pass --database <claim name>, or drop --database to write the credential of the shared target",
    ),
  );
  expect(writeBackupWriteCredential).not.toHaveBeenCalled();
});
