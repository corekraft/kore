import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  encryptDump,
  exportRecipients,
  s3ObjectAdmin,
  s3ObjectStore,
  stageLedgerCopy,
  type StageLedgerCopyOptions,
} from "../cluster/index.js";
import {
  absentLedgerCopyCredential,
  ledgerCopyCredentials,
} from "../security/index.js";
import { Readable } from "node:stream";
import { ledgerCopy, readStageLedger } from "./commands-backup-ledger.js";
import { fakeRepository, sharedRunner } from "./cli-support.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("../cluster/index.js");
vi.mock("../security/index.js");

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
const repository = fakeRepository(
  { name: "vps", provider: "managed", backup: declared },
  "/repo",
);
const fakeValue = (text: string): string => text.split("~").join("-");
const WRITE = {
  accessKeyId: fakeValue("AK~WRITE"),
  secretAccessKey: fakeValue("SK~WRITE"),
};
const RECIPIENTS = ["age1vps", "age1recovery"];
const LEDGER = '{"kind":"platform.rolled-out"}\n';

function readStdin() {
  return vi.fn(async () => LEDGER);
}

function copyPort(result: { warning?: string } = {}) {
  return { copy: vi.fn(async () => result) };
}

function stageLedgerCopyOptions(): StageLedgerCopyOptions {
  return vi.mocked(stageLedgerCopy).mock.calls[0]![0];
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(absentLedgerCopyCredential).mockResolvedValue(undefined);
  vi.mocked(ledgerCopyCredentials).mockResolvedValue(WRITE);
  vi.mocked(exportRecipients).mockResolvedValue(RECIPIENTS);
  vi.mocked(s3ObjectStore).mockReturnValue({ put: vi.fn(), list: vi.fn() });
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    list: vi.fn(async () => []),
    remove: vi.fn(),
    get: vi.fn(),
  });
  vi.mocked(stageLedgerCopy).mockReturnValue(copyPort());
});

test("with ledger-offsite-copy off, the copy prints a named skip before reading stdin, decrypting a credential or storing anything", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const stdin = readStdin();

  expect(await ledgerCopy(repository, sharedRunner, stdin)).toEqual({
    status: "skipped",
    environment: "vps",
    message:
      "ledger-offsite-copy is off in vps; the stage ledger copy runs only where that flag is on, so nothing was read or copied; the flag turns on only through harness flag activate, after its live-run outcome is recorded",
  });
  expect(featureEnabled).toHaveBeenCalledWith(
    expect.objectContaining({ name: "vps" }),
    "ledger-offsite-copy",
  );
  expect(stdin).not.toHaveBeenCalled();
  expect(absentLedgerCopyCredential).not.toHaveBeenCalled();
  expect(ledgerCopyCredentials).not.toHaveBeenCalled();
  expect(exportRecipients).not.toHaveBeenCalled();
  expect(stageLedgerCopy).not.toHaveBeenCalled();
});

test("with no ledger-copy-write credential, the copy prints a named skip, reads no stdin and copies nothing", async () => {
  const cause =
    "no ledger-copy-write credential at /run/credentials/ledger-copy-write";
  vi.mocked(absentLedgerCopyCredential).mockResolvedValue(cause);
  const stdin = readStdin();

  expect(await ledgerCopy(repository, sharedRunner, stdin)).toEqual({
    status: "skipped",
    environment: "vps",
    message: `${cause}; the stage ledger copy of vps was skipped, so nothing was read or copied; follow the section "Owner steps" in the record about the ledger copy write credential, 0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md, to create the credential on kore-agents, then rerun cat <ledger file> | kore backup ledger-copy --environment vps`,
  });
  expect(absentLedgerCopyCredential).toHaveBeenCalled();
  expect(stdin).not.toHaveBeenCalled();
  expect(ledgerCopyCredentials).not.toHaveBeenCalled();
  expect(stageLedgerCopy).not.toHaveBeenCalled();
});

test("the report holds no credential value, even though the write credential was read", async () => {
  const outcome = await ledgerCopy(repository, sharedRunner, readStdin());

  expect(JSON.stringify(outcome)).not.toContain(WRITE.secretAccessKey);
  expect(JSON.stringify(outcome)).not.toContain(WRITE.accessKeyId);
});

test("the ledger is read from stdin and handed to the copy unchanged", async () => {
  const port = copyPort();
  vi.mocked(stageLedgerCopy).mockReturnValue(port);

  await ledgerCopy(repository, sharedRunner, readStdin());

  expect(port.copy).toHaveBeenCalledExactlyOnceWith(LEDGER);
});

test("the copy is made for the named environment, to the recipients its .sops.yaml names, as an interim target", async () => {
  await ledgerCopy(repository, sharedRunner, readStdin());

  expect(exportRecipients).toHaveBeenCalledWith(repository);
  expect(stageLedgerCopy).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: repository.environment,
      recipients: RECIPIENTS,
      kind: "interim",
    }),
  );
});

test("the object store is built on the declared target with the write-only credential, never a read or delete one", async () => {
  await ledgerCopy(repository, sharedRunner, readStdin());

  expect(ledgerCopyCredentials).toHaveBeenCalled();
  expect(s3ObjectStore).toHaveBeenCalledWith({
    target: declared.target,
    credentials: WRITE,
  });
  expect(stageLedgerCopy).toHaveBeenCalledWith(
    expect.objectContaining({
      store: vi.mocked(s3ObjectStore).mock.results[0]!.value,
    }),
  );
});

test("the ledger is encrypted by age to the recipients the copy names, through the injected runner", async () => {
  vi.mocked(encryptDump).mockResolvedValue("AGE-CIPHERTEXT");

  await ledgerCopy(repository, sharedRunner, readStdin());
  const ciphertext = await stageLedgerCopyOptions().encrypt(RECIPIENTS, LEDGER);

  expect(encryptDump).toHaveBeenCalledWith(sharedRunner, RECIPIENTS, LEDGER);
  expect(ciphertext).toBe("AGE-CIPHERTEXT");
});

test("the result names the copy's environment and its bucket", async () => {
  const report = await ledgerCopy(repository, sharedRunner, readStdin());

  expect(report).toEqual({
    status: "copied",
    environment: "vps",
    bucket: "backups",
  });
});

test("an empty ledger is refused before any credential is read, and nothing is encrypted or stored", async () => {
  const stdin = vi.fn(async () => "  \n");

  await expect(ledgerCopy(repository, sharedRunner, stdin)).rejects.toThrow(
    "the stage ledger on stdin is empty for vps, so nothing was encrypted or stored; pipe the ledger in, as in cat <ledger file> | kore backup ledger-copy --environment vps",
  );
  expect(ledgerCopyCredentials).not.toHaveBeenCalled();
  expect(encryptDump).not.toHaveBeenCalled();
  expect(s3ObjectStore).not.toHaveBeenCalled();
});

test("the stage ledger is read whole from a pipe on stdin", async () => {
  const pipe = Readable.from([
    Buffer.from(LEDGER.slice(0, 10)),
    Buffer.from(LEDGER.slice(10)),
  ]);

  expect(await readStageLedger(pipe)).toBe(LEDGER);
});

test("a terminal on stdin is refused, naming the pipe to use, and nothing is read", async () => {
  const terminal = Object.assign(Readable.from([LEDGER]), { isTTY: true });

  await expect(readStageLedger(terminal)).rejects.toThrow(
    "stdin is a terminal, so nothing was read or copied; pipe the ledger in",
  );
  expect(terminal.readableDidRead).toBe(false);
});

test("the ledger folder is listed with the same write credential the copy uses, and the copy is told the bucket it names", async () => {
  const list = vi.fn(async () => []);
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    list,
    remove: vi.fn(),
    get: vi.fn(),
  });

  await ledgerCopy(repository, sharedRunner, readStdin());

  expect(s3ObjectAdmin).toHaveBeenCalledWith({
    target: declared.target,
    credentials: WRITE,
    listCredential: "write credential",
  });
  expect(stageLedgerCopy).toHaveBeenCalledWith(
    expect.objectContaining({ list, bucket: "backups" }),
  );
});

test("a freshness warning from the copy is reported with the copy", async () => {
  vi.mocked(stageLedgerCopy).mockReturnValue(
    copyPort({ warning: "freshness unknown: the target denied the listing" }),
  );

  expect(await ledgerCopy(repository, sharedRunner, readStdin())).toEqual({
    status: "copied",
    environment: "vps",
    bucket: "backups",
    warning: "freshness unknown: the target denied the listing",
  });
});

test("a repository with no backup.target is refused, naming the declaration to add", async () => {
  const undeclared = fakeRepository(
    { name: "vps", provider: "managed" },
    "/repo",
  );

  await expect(
    ledgerCopy(undeclared, sharedRunner, readStdin()),
  ).rejects.toThrow(
    "no backup.target is declared for vps; declare backup.target in the vps overlay",
  );
  expect(stageLedgerCopy).not.toHaveBeenCalled();
});
