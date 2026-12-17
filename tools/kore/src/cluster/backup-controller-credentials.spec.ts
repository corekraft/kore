import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { credentialFromDocument } from "./backup-credentials.js";
import {
  controllerCredentials,
  errorText,
} from "./backup-controller-credentials.js";

vi.mock("./backup-credentials.js", () => ({
  credentialFromDocument: vi.fn(),
}));

const CREDS = { accessKeyId: "AK-READ", secretAccessKey: "SK-READ" };
const DOCUMENT =
  "/repo/infra/environments/vps/controller-secrets/backup-write-read.enc.yaml";

test("a controller credential is decrypted from its controller-secrets document, with its output captured", async () => {
  const run = vi.fn(async () => ({
    stdout: '{"kind":"Secret"}',
    stderr: "",
    code: 0,
  }));
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: CREDS,
  });
  const runner = { run } as unknown as Runner;

  expect(
    await controllerCredentials(
      runner,
      "/repo",
      { name: "vps" },
      "backup-write-read",
      "kore backup prune",
    ),
  ).toEqual(CREDS);
  expect(run).toHaveBeenCalledWith(
    "sops",
    ["--decrypt", "--output-type", "json", DOCUMENT],
    { capture: true },
  );
  expect(credentialFromDocument).toHaveBeenCalledWith(
    '{"kind":"Secret"}',
    "backup-write-read",
    DOCUMENT,
  );
});

test("a document sops cannot decrypt is named with its path and the command to rerun, and no credential is read", async () => {
  const run = vi.fn(async () => {
    throw new Error("no identity matched");
  });
  const runner = { run } as unknown as Runner;

  await expect(
    controllerCredentials(
      runner,
      "/repo",
      { name: "vps" },
      "backup-write-read",
      "kore data restore",
    ),
  ).rejects.toThrow(
    `could not decrypt ${DOCUMENT}: no identity matched; check that SOPS_AGE_KEY_FILE holds this environment's age identity and that the document exists, then rerun kore data restore`,
  );
  expect(credentialFromDocument).not.toHaveBeenCalled();
});

test("an error reads as its message, and anything else reads as its text", () => {
  expect(errorText(new Error("boom"))).toBe("boom");
  expect(errorText("plain text")).toBe("plain text");
});

test("with keychain-secret-read on, a controller document is decrypted with its environment's age identity from its keychain item, in SOPS_AGE_KEY", async () => {
  const run = vi.fn<Runner["run"]>(async (command) => ({
    stdout: command === "security" ? "AGE-SECRET-KEY-1VPSEXAMPLE\n" : "{}",
    stderr: "",
    code: 0,
  }));
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: CREDS,
  });
  const runner = { run } as unknown as Runner;

  await controllerCredentials(
    runner,
    "/repo",
    { name: "vps", features: { "keychain-secret-read": true } },
    "backup-write-read",
    "kore backup prune",
  );

  expect(run).toHaveBeenCalledWith(
    "security",
    ["find-generic-password", "-s", "kore.sops-age.vps", "-a", "kore", "-w"],
    { capture: true },
  );
  const sops = run.mock.calls.find(([command]) => command === "sops");
  expect(sops?.[2]?.env?.["SOPS_AGE_KEY"]).toBe("AGE-SECRET-KEY-1VPSEXAMPLE");
});
