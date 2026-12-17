import { randomBytes } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { assertExpectedCluster } from "../cluster/index.js";
import { isLocalProvider } from "../config/index.js";
import { environmentStatePath } from "../runtime/index.js";
import { syncLocalSecrets } from "./secrets.js";
import { errno, fakeRepository, fakeRunner } from "./security-support.js";
import {
  NOW,
  ROTATION_ID,
  SECRETS_DIR,
  STATE_DIR,
  TOKEN,
  TOKEN_PATH,
  cluster,
  referenceSecret,
  sourceApplies,
} from "./secrets-support.js";

vi.mock("node:fs/promises");
vi.mock("node:crypto");
vi.mock("node:path");
vi.mock("../cluster/index.js");
vi.mock("../config/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../config/index.js")>();
  return { ...actual, isLocalProvider: vi.fn() };
});
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  environmentStatePath: vi.fn(),
}));

const keychainOn = fakeRepository({
  features: { "keychain-secret-read": true },
});

const keychainStdout =
  (items: Record<string, string>) =>
  (command: string, args: readonly string[]) => {
    if (command === "security") {
      return items[args[args.indexOf("-s") + 1] ?? ""] ?? "";
    }
    return cluster()(command, args);
  };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(dirname).mockReturnValue(STATE_DIR);
  vi.mocked(randomBytes).mockImplementation(((size: number) =>
    Buffer.alloc(size, 0x01)) as typeof randomBytes);
  vi.mocked(environmentStatePath).mockReturnValue(TOKEN_PATH);
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(assertExpectedCluster).mockResolvedValue(undefined);
  vi.mocked(readdir).mockResolvedValue([]);
  vi.mocked(readFile).mockRejectedValue(errno("ENOENT"));
});

afterEach(() => {
  vi.useRealTimers();
});

test("with keychain-secret-read on, the reference token comes from its keychain item and no token file is read or written", async () => {
  const { runner, run } = fakeRunner(
    keychainStdout({ "kore.local.reference-api-token": `${TOKEN}\n` }),
  );
  await syncLocalSecrets(keychainOn, runner);
  expect(run).toHaveBeenCalledWith(
    "security",
    [
      "find-generic-password",
      "-s",
      "kore.local.reference-api-token",
      "-a",
      "kore",
      "-w",
    ],
    { capture: true },
  );
  expect(readFile).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
  expect(sourceApplies(run)).toEqual([referenceSecret(TOKEN, ROTATION_ID)]);
});

test("with keychain-secret-read on, each encrypted document is decrypted with the age identity from its keychain item, passed as SOPS_AGE_KEY", async () => {
  vi.mocked(readdir).mockResolvedValue(["a.enc.yaml"] as never);
  const { runner, run } = fakeRunner(
    keychainStdout({
      "kore.local.reference-api-token": `${TOKEN}\n`,
      "kore.sops-age.local": "AGE-SECRET-KEY-1EXAMPLE\n",
    }),
  );
  await syncLocalSecrets(keychainOn, runner);
  const sops = run.mock.calls.find(([command]) => command === "sops");
  expect(sops?.[1]).toEqual(["--decrypt", `${SECRETS_DIR}/a.enc.yaml`]);
  expect(sops?.[2]?.env?.["SOPS_AGE_KEY"]).toBe("AGE-SECRET-KEY-1EXAMPLE");
});

test("with keychain-secret-read on, a rotation refuses with the named reason before any command runs or the token changes", async () => {
  const { runner, run } = fakeRunner(cluster());
  await expect(
    syncLocalSecrets(keychainOn, runner, { rotate: true, yes: true }),
  ).rejects.toThrow(
    new Error(
      "rotating the reference API token cannot write its keychain item kore.local.reference-api-token yet, so keychain-secret-read refuses; set keychain-secret-read to false in infra/environments/local/environment.yaml to rotate through the file",
    ),
  );
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});
