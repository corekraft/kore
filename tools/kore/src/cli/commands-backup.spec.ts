import { beforeEach, expect, test, vi } from "vitest";
import {
  backupJobPolicy,
  isR2Endpoint,
  pruneBackups,
  r2BackupLock,
  s3ObjectAdmin,
} from "../cluster/index.js";
import { terminalConfirm } from "../resolver/index.js";
import { backupCommand } from "./commands-backup.js";
import { ledgerCopy } from "./commands-backup-ledger.js";
import type { ActionHandler } from "./context.js";
import { mutateAction } from "./context.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("../cluster/index.js");
vi.mock("../resolver/index.js");
vi.mock("./context.js");
vi.mock("./output.js");
vi.mock("./commands-backup-ledger.js");

const declared = {
  target: {
    endpoint: "https://s3.example.com",
    bucket: "backups",
    region: "eu-west-1",
    pathStyle: true,
    kind: "interim",
    credentials: { secret: "backup-write" },
  },
  retention: { daily: 14 },
  schedule: "02:00",
};
const repository = fakeRepository({
  name: "vps",
  provider: "managed",
  backup: declared,
});
const READ = { accessKeyId: "AK-READ", secretAccessKey: "SK-READ" };

function actionsOf(): Record<string, ActionHandler> {
  return vi.mocked(mutateAction).mock.calls.at(-1)![1];
}

const flagged = fakeRepository({
  name: "vps",
  provider: "managed",
  backup: declared,
  features: { "database-backups": true },
});
const noRunTime = async () => ({});

beforeEach(() => {
  vi.resetAllMocks();
  delete process.env["KUBERNETES_SERVICE_HOST"];
  delete process.env["KORE_BACKUP_ENDPOINT"];
  vi.mocked(mutateAction).mockResolvedValue(0);
  vi.mocked(terminalConfirm).mockReturnValue(undefined);
  vi.mocked(pruneBackups).mockResolvedValue({
    status: "nothing-to-prune",
    bucket: "backups",
    deleted: [],
  });
});

test("backup prune is a mutation of the environment, and prints what the prune removed", async () => {
  const confirm = vi.fn(async () => true);
  vi.mocked(terminalConfirm).mockReturnValue(confirm);
  vi.mocked(pruneBackups).mockResolvedValue({
    status: "pruned",
    bucket: "backups",
    deleted: ["vps/golden-path/pg-main/app/2026-11-01T02-00-00Z.sql.age"],
  });
  const context = fakeContext({
    command: "backup",
    action: "prune",
    repository,
    json: true,
  });

  expect(await backupCommand(context)).toBe(0);
  expect(mutateAction).toHaveBeenCalledWith(context, expect.any(Object));
  await actionsOf().prune!(context, sharedRunner);

  expect(terminalConfirm).toHaveBeenCalledWith(Boolean(process.stdin.isTTY));
  expect(pruneBackups).toHaveBeenCalledWith(repository, {
    runner: sharedRunner,
    admin: expect.any(Function),
    confirm,
    inCluster: false,
  });
  expect(print).toHaveBeenCalledWith(
    {
      status: "pruned",
      bucket: "backups",
      deleted: ["vps/golden-path/pg-main/app/2026-11-01T02-00-00Z.sql.age"],
    },
    true,
  );
});

test("backup prune prints the reason in the JSON report when no full set exists", async () => {
  vi.mocked(pruneBackups).mockResolvedValue({
    status: "nothing-to-prune",
    bucket: "backups",
    deleted: [],
    reason: "no full set of dump, manifest and signature exists under vps/app",
  });
  const context = fakeContext({
    command: "backup",
    action: "prune",
    repository,
    json: true,
  });

  expect(await backupCommand(context)).toBe(0);
  await actionsOf().prune!(context, sharedRunner);

  expect(print).toHaveBeenCalledWith(
    {
      status: "nothing-to-prune",
      bucket: "backups",
      deleted: [],
      reason:
        "no full set of dump, manifest and signature exists under vps/app",
    },
    true,
  );
});

test("the prune's admin is built against the declared target, for whichever credential the prune passes", async () => {
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    list: async () => [],
    remove: async () => undefined,
    get: async () => "",
  });
  const context = fakeContext({
    command: "backup",
    action: "prune",
    repository,
  });
  await backupCommand(context);
  await actionsOf().prune!(context, sharedRunner);

  const { admin } = vi.mocked(pruneBackups).mock.calls[0]![1];
  admin(READ);
  expect(s3ObjectAdmin).toHaveBeenCalledWith({
    target: declared.target,
    credentials: READ,
  });
});

test("ledger-copy is a mutation of the environment that copies the stage ledger from stdin, and prints what it stored", async () => {
  vi.mocked(ledgerCopy).mockResolvedValue({
    status: "copied",
    environment: "vps",
    bucket: "backups",
  });
  const context = fakeContext({
    command: "backup",
    action: "ledger-copy",
    repository,
    json: true,
  });

  expect(await backupCommand(context)).toBe(0);
  expect(mutateAction).toHaveBeenCalledWith(context, expect.any(Object));
  await actionsOf()["ledger-copy"]!(context, sharedRunner);

  expect(ledgerCopy).toHaveBeenCalledWith(repository, sharedRunner);
  expect(print).toHaveBeenCalledWith(
    { status: "copied", environment: "vps", bucket: "backups" },
    true,
  );
});

test("inside a pod the prune is told so, and refuses to run", async () => {
  process.env["KUBERNETES_SERVICE_HOST"] = "10.43.0.1";
  const context = fakeContext({
    command: "backup",
    action: "prune",
    repository,
  });
  await backupCommand(context);
  await actionsOf().prune!(context, sharedRunner);
  expect(vi.mocked(pruneBackups).mock.calls[0]![1].inCluster).toBe(true);
});

test("a backup command on an environment with no backup.target refuses before anything runs, naming the overlay fix", async () => {
  const undeclared = fakeRepository({ name: "vps", provider: "managed" });
  const context = fakeContext({
    command: "backup",
    action: "prune",
    repository: undeclared,
  });
  await expect(backupCommand(context)).rejects.toThrow(
    new Error(
      "no backup.target is declared for vps; declare backup.target in the vps overlay (ADR 0155)",
    ),
  );
  expect(mutateAction).not.toHaveBeenCalled();
  expect(pruneBackups).not.toHaveBeenCalled();
});

test("backup policy prints the job's write-only policy for the declared bucket, typed s3, and mutates nothing", async () => {
  const policy = { Version: "2012-10-17", Statement: [] } as const;
  vi.mocked(isR2Endpoint).mockReturnValue(false);
  vi.mocked(backupJobPolicy).mockReturnValue(policy);
  const context = fakeContext({
    command: "backup",
    action: "policy",
    repository,
    json: true,
  });

  expect(await backupCommand(context, noRunTime)).toBe(0);

  expect(isR2Endpoint).toHaveBeenCalledWith("https://s3.example.com");
  expect(backupJobPolicy).toHaveBeenCalledWith("backups", "vps");
  expect(print).toHaveBeenCalledWith({ type: "s3", ...policy }, true);
  expect(mutateAction).not.toHaveBeenCalled();
  expect(pruneBackups).not.toHaveBeenCalled();
});

test("backup policy on an R2 target prints the R2 bucket lock typed r2-lock, not the S3 policy, and mutates nothing", async () => {
  const r2 = fakeRepository({
    name: "vps",
    provider: "managed",
    backup: {
      ...declared,
      target: {
        ...declared.target,
        endpoint: "https://0123abcd.r2.cloudflarestorage.com",
      },
    },
  });
  const lock = {
    bucket: "backups",
    key: "Object Read & Write, limited to this bucket",
    lock: "every object is locked for 13 days from its upload; a delete or an overwrite is refused until then",
    expiry: "R2 deletes every object 14 days after its upload",
    note: "R2 has no bucket policy, so the bucket lock, not a policy, protects the bucket",
    stack: "infra/tofu/stacks/backup-bucket",
  };
  vi.mocked(isR2Endpoint).mockReturnValue(true);
  vi.mocked(r2BackupLock).mockReturnValue(lock);
  const context = fakeContext({
    command: "backup",
    action: "policy",
    repository: r2,
    json: false,
  });

  expect(await backupCommand(context, noRunTime)).toBe(0);

  expect(r2BackupLock).toHaveBeenCalledWith("backups", 14);
  expect(backupJobPolicy).not.toHaveBeenCalled();
  expect(print).toHaveBeenCalledWith({ type: "r2-lock", ...lock }, false);
  expect(mutateAction).not.toHaveBeenCalled();
  expect(pruneBackups).not.toHaveBeenCalled();
});

test("backup policy reads the run-time KORE_BACKUP_ENDPOINT in place of the overlay placeholder, so an R2 target prints the R2 lock", async () => {
  const r2Endpoint = "https://0123abcd.r2.cloudflarestorage.com";
  const lock = {
    bucket: "backups",
    key: "Object Read & Write, limited to this bucket",
    lock: "every object is locked for 13 days from its upload; a delete or an overwrite is refused until then",
    expiry: "R2 deletes every object 14 days after its upload",
    note: "R2 has no bucket policy, so the bucket lock, not a policy, protects the bucket",
    stack: "infra/tofu/stacks/backup-bucket",
  };
  vi.mocked(isR2Endpoint).mockReturnValue(true);
  vi.mocked(r2BackupLock).mockReturnValue(lock);
  const context = fakeContext({
    command: "backup",
    action: "policy",
    repository: flagged,
    json: false,
  });

  expect(
    await backupCommand(context, async () => ({
      KORE_BACKUP_ENDPOINT: r2Endpoint,
    })),
  ).toBe(0);

  expect(isR2Endpoint).toHaveBeenCalledWith(r2Endpoint);
  expect(isR2Endpoint).not.toHaveBeenCalledWith("https://s3.example.com");
  expect(r2BackupLock).toHaveBeenCalledWith("backups", 14);
  expect(backupJobPolicy).not.toHaveBeenCalled();
  expect(print).toHaveBeenCalledWith({ type: "r2-lock", ...lock }, false);
});

test("backup policy keeps the declared endpoint, and reads no run-time value, while database-backups is off", async () => {
  const loadValues = vi.fn(async () => ({
    KORE_BACKUP_ENDPOINT: "https://0123abcd.r2.cloudflarestorage.com",
  }));
  vi.mocked(isR2Endpoint).mockReturnValue(false);
  vi.mocked(backupJobPolicy).mockReturnValue({
    Version: "2012-10-17",
    Statement: [],
  });
  const context = fakeContext({
    command: "backup",
    action: "policy",
    repository,
    json: true,
  });

  expect(await backupCommand(context, loadValues)).toBe(0);

  expect(loadValues).not.toHaveBeenCalled();
  expect(isR2Endpoint).toHaveBeenCalledWith("https://s3.example.com");
});

test("backup policy prefers KORE_BACKUP_ENDPOINT in the environment over the run-time file", async () => {
  const fromEnv = "https://env-account.r2.cloudflarestorage.com";
  process.env["KORE_BACKUP_ENDPOINT"] = fromEnv;
  vi.mocked(isR2Endpoint).mockReturnValue(false);
  vi.mocked(backupJobPolicy).mockReturnValue({
    Version: "2012-10-17",
    Statement: [],
  });
  const context = fakeContext({
    command: "backup",
    action: "policy",
    repository: flagged,
    json: true,
  });

  await backupCommand(context, async () => ({
    KORE_BACKUP_ENDPOINT: "https://file-account.r2.cloudflarestorage.com",
  }));

  expect(isR2Endpoint).toHaveBeenCalledWith(fromEnv);
});

test("backup policy keeps the declared placeholder when KORE_BACKUP_ENDPOINT is empty in the environment and in the run-time file", async () => {
  process.env["KORE_BACKUP_ENDPOINT"] = "";
  const policy = { Version: "2012-10-17", Statement: [] } as const;
  vi.mocked(isR2Endpoint).mockReturnValue(false);
  vi.mocked(backupJobPolicy).mockReturnValue(policy);
  const context = fakeContext({
    command: "backup",
    action: "policy",
    repository: flagged,
    json: true,
  });

  expect(
    await backupCommand(context, async () => ({ KORE_BACKUP_ENDPOINT: "" })),
  ).toBe(0);

  expect(isR2Endpoint).toHaveBeenCalledWith("https://s3.example.com");
  expect(r2BackupLock).not.toHaveBeenCalled();
  expect(print).toHaveBeenCalledWith({ type: "s3", ...policy }, true);
});
