import { afterEach, expect, test, vi } from "vitest";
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
const IDENTITY = "/keys/backup-identity.txt";
const ENVIRONMENT_IDENTITY = "/keys/controller-identity.txt";
const SOPS_ARGS = ["--decrypt", "--output-type", "json", DOCUMENT];

afterEach(() => {
  vi.unstubAllEnvs();
});

function sopsRunner() {
  const run = vi.fn(async () => ({
    stdout: '{"kind":"Secret"}',
    stderr: "",
    code: 0,
  }));
  return { run, runner: { run } as unknown as Runner };
}

test("a controller credential is decrypted from its controller-secrets document, with its output captured", async () => {
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  const { run, runner } = sopsRunner();
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: CREDS,
  });

  expect(
    await controllerCredentials(runner, "/repo", "vps", "backup-write-read", {
      rerun: "kore backup prune",
    }),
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
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  const run = vi.fn(async () => {
    throw new Error("no identity matched");
  });
  const runner = { run } as unknown as Runner;

  await expect(
    controllerCredentials(runner, "/repo", "vps", "backup-write-read", {
      rerun: "kore data restore",
    }),
  ).rejects.toThrow(
    `could not decrypt ${DOCUMENT}: no identity matched; check that SOPS_AGE_KEY_FILE holds this environment's age identity and that the document exists, then rerun kore data restore`,
  );
  expect(credentialFromDocument).not.toHaveBeenCalled();
});

test("with an identity path and no SOPS_AGE_KEY_FILE in the environment, sops gets the path as SOPS_AGE_KEY_FILE for that one process", async () => {
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  const { run, runner } = sopsRunner();
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: CREDS,
  });

  await controllerCredentials(runner, "/repo", "vps", "backup-write-read", {
    rerun: "kore data restore",
    identity: IDENTITY,
  });
  expect(run).toHaveBeenCalledWith("sops", SOPS_ARGS, {
    capture: true,
    env: expect.objectContaining({ SOPS_AGE_KEY_FILE: IDENTITY }),
  });
  expect(process.env["SOPS_AGE_KEY_FILE"]).toBe("");
});

test("with no identity path, sops keeps the SOPS_AGE_KEY_FILE of the environment and gets no override", async () => {
  vi.stubEnv("SOPS_AGE_KEY_FILE", ENVIRONMENT_IDENTITY);
  const { run, runner } = sopsRunner();
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: CREDS,
  });

  await controllerCredentials(runner, "/repo", "vps", "backup-write-read", {
    rerun: "kore data restore",
  });
  expect(run).toHaveBeenCalledWith("sops", SOPS_ARGS, { capture: true });
});

test("with both an identity path and SOPS_AGE_KEY_FILE in the environment, the environment's value wins, because the controller key can differ from the backup key", async () => {
  vi.stubEnv("SOPS_AGE_KEY_FILE", ENVIRONMENT_IDENTITY);
  const { run, runner } = sopsRunner();
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: CREDS,
  });

  await controllerCredentials(runner, "/repo", "vps", "backup-write-read", {
    rerun: "kore data restore",
    identity: IDENTITY,
  });
  expect(run).toHaveBeenCalledWith("sops", SOPS_ARGS, { capture: true });
});

test("with neither an identity path nor SOPS_AGE_KEY_FILE, sops runs with no identity override", async () => {
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  const { run, runner } = sopsRunner();
  vi.mocked(credentialFromDocument).mockReturnValue({
    namespace: "kore-backup",
    credentials: CREDS,
  });

  await controllerCredentials(runner, "/repo", "vps", "backup-write-read", {
    rerun: "kore data restore",
  });
  expect(run).toHaveBeenCalledWith("sops", SOPS_ARGS, { capture: true });
});

test("a decrypt failure with an identity path does not write the path into the error", async () => {
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  const run = vi.fn(async () => {
    throw new Error("no identity matched");
  });
  const runner = { run } as unknown as Runner;

  const failure = await controllerCredentials(
    runner,
    "/repo",
    "vps",
    "backup-write-read",
    { rerun: "kore data restore", identity: IDENTITY },
  ).catch((error: unknown) => error);
  expect(errorText(failure)).toContain("then rerun kore data restore");
  expect(errorText(failure)).not.toContain(IDENTITY);
});

test("an error reads as its message, and anything else reads as its text", () => {
  expect(errorText(new Error("boom"))).toBe("boom");
  expect(errorText("plain text")).toBe("plain text");
});
