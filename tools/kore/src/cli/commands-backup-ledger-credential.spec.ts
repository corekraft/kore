import { access, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  encryptDump,
  exportRecipients,
  s3ObjectAdmin,
  s3ObjectStore,
  stageLedgerCopy,
} from "../cluster/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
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
  s3ObjectAdmin: vi.fn(),
  s3ObjectStore: vi.fn(),
  stageLedgerCopy: vi.fn(),
}));

const DOCUMENT = "/repo/infra/environments/vps/secrets/backup-write.enc.yaml";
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

function sopsDocument(): string {
  return JSON.stringify({
    kind: "Secret",
    metadata: { name: "backup-write", namespace: "kore-backup" },
    stringData: {
      AWS_ACCESS_KEY_ID: ACCESS_KEY,
      AWS_SECRET_ACCESS_KEY: SECRET_KEY,
    },
  });
}

const run = vi.fn<Runner["run"]>(async (command): Promise<RunResult> => ({
  stdout: command === "sops" ? sopsDocument() : "",
  stderr: "",
  code: 0,
}));
const runner = { run } as unknown as Runner;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "ledger-offsite-copy",
  );
  vi.mocked(access).mockResolvedValue(undefined);
  vi.mocked(readFile).mockResolvedValue(Buffer.from("ciphertext"));
  vi.mocked(exportRecipients).mockResolvedValue(["age1vps"]);
  vi.mocked(encryptDump).mockResolvedValue("AGE-CIPHERTEXT");
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    list: vi.fn(async () => []),
    remove: vi.fn(),
    get: vi.fn(),
  });
  vi.mocked(s3ObjectStore).mockReturnValue({ put: vi.fn() });
});

test("with ledger-offsite-copy on and database-backups off, the copy reads its write credential and applies no Secret", async () => {
  const port = { copy: vi.fn(async () => ({})) };
  vi.mocked(stageLedgerCopy).mockReturnValue(port);

  const report = await ledgerCopy(repository, runner, async () => LEDGER);

  expect(report).toEqual({
    status: "copied",
    environment: "vps",
    bucket: "backups",
  });
  expect(readFile).toHaveBeenCalledExactlyOnceWith(DOCUMENT);
  expect(run.mock.calls).toEqual([
    [
      "sops",
      ["--decrypt", "--output-type", "json", DOCUMENT],
      { capture: true },
    ],
  ]);
  expect(s3ObjectStore).toHaveBeenCalledWith({
    target: declared.target,
    credentials: { accessKeyId: ACCESS_KEY, secretAccessKey: SECRET_KEY },
  });
  expect(port.copy).toHaveBeenCalledExactlyOnceWith(LEDGER);
});
