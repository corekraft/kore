import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { assertExpectedCluster } from "../cluster/index.js";
import { featureEnabled, isLocalProvider } from "../config/index.js";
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

const SKIPPED_CANARY = "infra/environments/local/secrets/sops-canary.enc.yaml";

beforeEach(() => {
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

function noAgeIdentity(): void {
  vi.stubEnv("SOPS_AGE_KEY", "");
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  vi.mocked(access).mockRejectedValue(errno("ENOENT"));
}

function decryptFails(): ReturnType<typeof fakeRunner> {
  const answer = cluster();
  const fake = fakeRunner(answer);
  fake.run.mockImplementation(async (command, args) => {
    if (command === "sops") {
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
  const { runner, run } = decryptFails();
  await expect(syncLocalSecrets(flagged, runner)).resolves.toBe(0);
  expect(run.mock.calls.some(([command]) => command === "sops")).toBe(false);
  expect(stderr).toHaveBeenCalledTimes(1);
  expect(stderr).toHaveBeenCalledWith(
    expect.stringContaining("skipped: no age identity"),
  );
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(SKIPPED_CANARY));
  expect(
    run.mock.calls.some(
      ([command, args]) => command === "kubectl" && args.includes("apply"),
    ),
  ).toBe(true);
});

test("with the flag on and an age identity, a sync still fails when a sops decrypt fails, and names no skip", async () => {
  vi.stubEnv("SOPS_AGE_KEY", "identity-present");
  vi.mocked(readdir).mockResolvedValue(["sops-canary.enc.yaml"] as never);
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner } = decryptFails();
  await expect(syncLocalSecrets(flagged, runner)).rejects.toThrow(
    "Failed to get the data key",
  );
  expect(stderr).not.toHaveBeenCalled();
});

test("with the flag off and no age identity, a sync still fails when a sops decrypt fails, as before the flag existed", async () => {
  noAgeIdentity();
  vi.mocked(readdir).mockResolvedValue(["sops-canary.enc.yaml"] as never);
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const { runner, run } = decryptFails();
  await expect(syncLocalSecrets(unflagged, runner)).rejects.toThrow(
    "Failed to get the data key",
  );
  expect(run).toHaveBeenCalledWith(...decrypt("sops-canary.enc.yaml"));
  expect(stderr).not.toHaveBeenCalled();
});

test("with the flag on, an age key file named by the variable SOPS_AGE_KEY_FILE counts as an identity, so each file is decrypted", async () => {
  vi.stubEnv("SOPS_AGE_KEY", "");
  vi.stubEnv("SOPS_AGE_KEY_FILE", "/keys/operator.txt");
  vi.mocked(access).mockImplementation(async (path) => {
    if (String(path) !== "/keys/operator.txt") {
      throw errno("ENOENT");
    }
  });
  vi.mocked(readdir).mockResolvedValue(["a.enc.yaml"] as never);
  const { runner, run } = fakeRunner(cluster());
  await syncLocalSecrets(flagged, runner);
  expect(run).toHaveBeenCalledWith(...decrypt("a.enc.yaml"));
});

test("with the flag on, an age key file at the default location of sops counts as an identity, so each file is decrypted", async () => {
  noAgeIdentity();
  vi.mocked(access).mockImplementation(async (path) => {
    if (!String(path).endsWith("sops/age/keys.txt")) {
      throw errno("ENOENT");
    }
  });
  vi.mocked(readdir).mockResolvedValue(["a.enc.yaml"] as never);
  const { runner, run } = fakeRunner(cluster());
  await syncLocalSecrets(flagged, runner);
  expect(run).toHaveBeenCalledWith(...decrypt("a.enc.yaml"));
});
