import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { credentialFromDocument } from "../cluster/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { backupWriteCredentials } from "./backup-credentials.js";

vi.mock("node:fs/promises");
vi.mock("../cluster/index.js", () => ({ credentialFromDocument: vi.fn() }));
vi.mock("../images/index.js", () => ({
  withSecretsRedacted: vi.fn(async (_secrets, operation) => await operation()),
}));

const identity = "AGE-SECRET-KEY-1NONPRODEXAMPLE";
const DOCUMENT =
  "/repo/infra/environments/nonprod/secrets/backup-write.enc.yaml";

const nonprod = (): Repository =>
  ({
    root: "/repo",
    environment: {
      name: "nonprod",
      provider: "managed",
      kubeContext: "kore-nonprod",
      features: { "keychain-secret-read": true },
      backup: { target: { credentials: { secret: "backup-write" } } },
    },
  }) as unknown as Repository;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readFile).mockResolvedValue(Buffer.from("ciphertext"));
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: { accessKeyId: "AK", secretAccessKey: "SK" },
  });
});

test("with keychain-secret-read on, the backup document is decrypted with the nonprod age identity from its keychain item, in SOPS_AGE_KEY", async () => {
  const run = vi.fn<Runner["run"]>(async (command): Promise<RunResult> => {
    if (command === "security") {
      return { stdout: `${identity}\n`, stderr: "", code: 0 };
    }
    return { stdout: "{}", stderr: "", code: 0 };
  });
  const runner = { run } as unknown as Runner;

  await backupWriteCredentials(nonprod(), runner);

  expect(run).toHaveBeenCalledWith(
    "security",
    [
      "find-generic-password",
      "-s",
      "kore.sops-age.nonprod",
      "-a",
      "kore",
      "-w",
    ],
    { capture: true },
  );
  const sops = run.mock.calls.find(([command]) => command === "sops");
  expect(sops?.[1]).toEqual(["--decrypt", "--output-type", "json", DOCUMENT]);
  expect(sops?.[2]?.env?.["SOPS_AGE_KEY"]).toBe(identity);
});
