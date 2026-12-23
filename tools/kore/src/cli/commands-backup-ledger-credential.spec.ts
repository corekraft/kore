import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  encryptDump,
  exportRecipients,
  s3ObjectStore,
  stageLedgerCopy,
} from "../cluster/index.js";
import type { Runner } from "../runtime/index.js";
import { ledgerCopy } from "./commands-backup-ledger.js";
import { fakeRepository } from "./cli-support.js";

vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  access: vi.fn(),
  readFile: vi.fn(),
}));
vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("../cluster/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../cluster/index.js")>()),
  encryptDump: vi.fn(),
  exportRecipients: vi.fn(),
  s3ObjectStore: vi.fn(),
  stageLedgerCopy: vi.fn(),
}));

const CREDENTIALS = "/run/credentials/kore-ledger-copy";
const CREDENTIAL_FILE = join(CREDENTIALS, "ledger-copy-write");
const ACCESS_KEY = ["write", "access", "key"].join("-");
const SECRET_KEY = ["write", "secret", "value"].join("-");
const LEDGER = '{"kind":"platform.rolled-out"}\n';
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

const run = vi.fn<Runner["run"]>();
const runner = { run } as unknown as Runner;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CREDENTIALS_DIRECTORY", CREDENTIALS);
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "ledger-offsite-copy",
  );
  vi.mocked(access).mockResolvedValue(undefined);
  vi.mocked(readFile).mockResolvedValue(
    JSON.stringify({
      AWS_ACCESS_KEY_ID: ACCESS_KEY,
      AWS_SECRET_ACCESS_KEY: SECRET_KEY,
    }),
  );
  vi.mocked(exportRecipients).mockResolvedValue(["age1vps"]);
  vi.mocked(encryptDump).mockResolvedValue("AGE-CIPHERTEXT");
  vi.mocked(s3ObjectStore).mockReturnValue({ put: vi.fn(), list: vi.fn() });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("with ledger-offsite-copy on, the copy reads its write credential from the systemd credentials folder and runs no sops", async () => {
  const port = { copy: vi.fn(async () => ({})) };
  vi.mocked(stageLedgerCopy).mockReturnValue(port);

  const report = await ledgerCopy(repository, runner, async () => LEDGER);

  expect(report).toEqual({
    status: "copied",
    environment: "vps",
    bucket: "backups",
  });
  expect(readFile).toHaveBeenCalledExactlyOnceWith(CREDENTIAL_FILE, "utf8");
  expect(run).not.toHaveBeenCalled();
  expect(s3ObjectStore).toHaveBeenCalledWith({
    target: declared.target,
    credentials: { accessKeyId: ACCESS_KEY, secretAccessKey: SECRET_KEY },
  });
  expect(port.copy).toHaveBeenCalledExactlyOnceWith(LEDGER);
});

test("with no ledger-copy-write credential file, the copy prints a named skip and reads no credential", async () => {
  vi.mocked(access).mockRejectedValue(
    Object.assign(new Error("missing"), { code: "ENOENT" }),
  );

  const report = await ledgerCopy(repository, runner, async () => LEDGER);

  expect(report).toEqual({
    status: "skipped",
    environment: "vps",
    message: `no ledger-copy-write credential at ${CREDENTIAL_FILE}; the stage ledger copy of vps was skipped, so nothing was read or copied; follow the section "Owner steps" in the record about the ledger copy write credential, 0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md, to create the credential on kore-agents, then rerun cat <ledger file> | kore backup ledger-copy --environment vps`,
  });
  expect(readFile).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});
