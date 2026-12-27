import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { assertExpectedCluster } from "../cluster/index.js";
import {
  featureEnabled,
  isAgeRecipient,
  isLocalProvider,
} from "../config/index.js";
import { environmentStatePath } from "../runtime/index.js";
import { syncLocalSecrets } from "./secrets.js";
import { errno, fakeRepository, fakeRunner } from "./security-support.js";
import {
  SECRETS_DIR,
  STATE_DIR,
  TOKEN_PATH,
  cluster,
} from "./secrets-support.js";

const SKIP_FLAG = "local-up-skip-without-identity";
const flagged = fakeRepository({ features: { [SKIP_FLAG]: true } });
const unflagged = fakeRepository();
const IDENTITY = ["AGE-SECRET-KEY-1", "Q".repeat(58)].join("");
const PUBLIC = `age1${"q".repeat(58)}`;
const OTHER = `age1${"p".repeat(58)}`;
const KEY_FILE = "/keys/operator.txt";
const SKIPPED = "skipped: no matching age identity";

vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("../cluster/index.js");
vi.mock("../config/index.js");
vi.mock("../runtime/index.js");

const decrypt = (file: string) => [
  "sops",
  ["--decrypt", `${SECRETS_DIR}/${file}`],
  { capture: true },
];

function readsFrom(files: Record<string, string>): void {
  vi.mocked(readFile).mockImplementation(async (path) => {
    const name = Object.keys(files).find((suffix) =>
      (path as string).endsWith(suffix),
    );
    if (name === undefined) {
      throw errno("ENOENT");
    }
    return files[name] as string;
  });
}

const skippedFile = (file: string) =>
  `infra/environments/local/secrets/${file}`;

beforeEach(() => {
  vi.mocked(isAgeRecipient).mockImplementation((value) =>
    value.startsWith("age1"),
  );
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(dirname).mockReturnValue(STATE_DIR);
  vi.mocked(environmentStatePath).mockReturnValue(TOKEN_PATH);
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) => environment.features?.[flag] === true,
  );
  vi.mocked(assertExpectedCluster).mockResolvedValue(undefined);
  vi.mocked(readdir).mockResolvedValue([]);
  vi.mocked(readFile).mockRejectedValue(errno("ENOENT"));
  vi.mocked(access).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function identityEnv(key: string, file = ""): void {
  vi.stubEnv("SOPS_AGE_KEY", key);
  vi.stubEnv("SOPS_AGE_KEY_FILE", file);
}

function noAgeIdentity(): void {
  identityEnv("");
  vi.mocked(access).mockRejectedValue(errno("ENOENT"));
}

function encrypted(recipient: string): string {
  return `value: ENC[AES256_GCM,data:x]\nsops:\n  age:\n    - recipient: ${recipient}\n`;
}

function runnerFor({ failDecrypt = false }: { failDecrypt?: boolean } = {}) {
  const answer = cluster();
  const fake = fakeRunner(answer);
  fake.run.mockImplementation(async (command, args) => {
    if (command === "age-keygen") {
      return { stdout: `${PUBLIC}\n`, stderr: "", code: 0 };
    }
    if (command === "sops" && failDecrypt) {
      throw new Error(
        "sops --decrypt failed (128): Failed to get the data key",
      );
    }
    return { stdout: answer(command, args), stderr: "", code: 0 };
  });
  return fake;
}

test("with the flag on and no age identity, a sync skips each sops decrypt, names the skipped file, and still applies the other steps", async () => {
  noAgeIdentity();
  vi.mocked(readdir).mockResolvedValue(["sops-canary.enc.yaml"] as never);
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner, run } = runnerFor({ failDecrypt: true });
  await expect(syncLocalSecrets(flagged, runner)).resolves.toBe(0);
  expect(run.mock.calls.some(([command]) => command === "sops")).toBe(false);
  expect(stderr).toHaveBeenCalledTimes(1);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(SKIPPED));
  expect(stderr).toHaveBeenCalledWith(
    expect.stringContaining(skippedFile("sops-canary.enc.yaml")),
  );
  expect(
    run.mock.calls.some(
      ([command, args]) => command === "kubectl" && args.includes("apply"),
    ),
  ).toBe(true);
});

test("with the flag on and an age identity that is not a recipient of one file, a sync skips that file, names it, and decrypts the file the identity is a recipient of", async () => {
  identityEnv(IDENTITY);
  vi.mocked(readdir).mockResolvedValue([
    "alpha.enc.yaml",
    "beta.enc.yaml",
  ] as never);
  readsFrom({
    "alpha.enc.yaml": encrypted(OTHER),
    "beta.enc.yaml": encrypted(PUBLIC),
  });
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner, run } = runnerFor();
  await expect(syncLocalSecrets(flagged, runner)).resolves.toBe(1);
  expect(run).toHaveBeenCalledWith(...decrypt("beta.enc.yaml"));
  expect(run).not.toHaveBeenCalledWith(...decrypt("alpha.enc.yaml"));
  expect(stderr).toHaveBeenCalledTimes(1);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(SKIPPED));
  expect(stderr).toHaveBeenCalledWith(
    expect.stringContaining(skippedFile("alpha.enc.yaml")),
  );
});

test("with the flag on and a matching age identity, a sync still fails when a sops decrypt fails, and names no skip", async () => {
  identityEnv(IDENTITY);
  vi.mocked(readdir).mockResolvedValue(["alpha.enc.yaml"] as never);
  readsFrom({ "alpha.enc.yaml": encrypted(PUBLIC) });
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner } = runnerFor({ failDecrypt: true });
  await expect(syncLocalSecrets(flagged, runner)).rejects.toThrow(
    "Failed to get the data key",
  );
  expect(stderr).not.toHaveBeenCalled();
});

test.each([
  ["the key file named by SOPS_AGE_KEY_FILE", KEY_FILE, KEY_FILE],
  ["the key file at the default location of sops", "", "sops/age/keys.txt"],
])(
  "with the flag on, an age identity in %s that is a recipient of a file decrypts that file",
  async (_where, file, keyPath) => {
    identityEnv("", file);
    vi.mocked(readdir).mockResolvedValue(["alpha.enc.yaml"] as never);
    readsFrom({ [keyPath]: IDENTITY, "alpha.enc.yaml": encrypted(PUBLIC) });
    const { runner, run } = runnerFor();
    await syncLocalSecrets(flagged, runner);
    expect(run).toHaveBeenCalledWith(...decrypt("alpha.enc.yaml"));
  },
);

test("with the flag on, no message or log line holds the private key, and the key reaches age-keygen only on stdin", async () => {
  identityEnv(IDENTITY);
  vi.mocked(readdir).mockResolvedValue([
    "alpha.enc.yaml",
    "beta.enc.yaml",
  ] as never);
  readsFrom({
    "alpha.enc.yaml": encrypted(OTHER),
    "beta.enc.yaml": encrypted(PUBLIC),
  });
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner, run } = runnerFor({ failDecrypt: true });
  const failure = await syncLocalSecrets(flagged, runner).catch(
    (error: unknown) => String(error),
  );
  expect(failure).toContain("Failed to get the data key");
  expect(failure).not.toContain(IDENTITY);
  const written = stderr.mock.calls.map(([text]) => String(text)).join("");
  expect(written).toContain(SKIPPED);
  expect(written).not.toContain(IDENTITY);
  expect(JSON.stringify(run.mock.calls.map(([, args]) => args))).not.toContain(
    IDENTITY,
  );
  expect(run).toHaveBeenCalledWith("age-keygen", ["-y"], {
    capture: true,
    input: IDENTITY,
  });
});

test("with the flag off and no age identity, a sync still fails when a sops decrypt fails, as before the flag existed", async () => {
  noAgeIdentity();
  vi.mocked(readdir).mockResolvedValue(["sops-canary.enc.yaml"] as never);
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner, run } = runnerFor({ failDecrypt: true });
  await expect(syncLocalSecrets(unflagged, runner)).rejects.toThrow(
    "Failed to get the data key",
  );
  expect(run).toHaveBeenCalledWith(...decrypt("sops-canary.enc.yaml"));
  expect(stderr).not.toHaveBeenCalled();
});
