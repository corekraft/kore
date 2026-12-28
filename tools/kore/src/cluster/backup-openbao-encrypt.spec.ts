import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { encryptSnapshot } from "./backup-openbao-encrypt.js";

const checks = vi.hoisted(() => ({
  assertCompleteSnapshot: vi.fn(),
  assertArmoredAge: vi.fn(),
}));
const exportArgs = vi.hoisted(() => ({ ageArguments: vi.fn() }));

vi.mock("./backup-openbao-check.js", () => checks);
vi.mock("./export.js", () => exportArgs);

const SNAPSHOT = Buffer.from("a complete snapshot");
const RECIPIENTS = ["age1first", "age1second"];
const AGE_ARGUMENTS = [
  "--armor",
  "--recipient",
  "age1first",
  "--recipient",
  "age1second",
];
const ARMORED =
  "-----BEGIN AGE ENCRYPTED FILE-----\nFAKE\n-----END AGE ENCRYPTED FILE-----\n";

function ageThatAnswers(stdout: string): { runner: Runner; run: unknown } {
  const run = vi.fn().mockResolvedValue({ stdout, stderr: "", code: 0 });
  return { runner: { run }, run };
}

beforeEach(() => {
  vi.resetAllMocks();
  exportArgs.ageArguments.mockReturnValue(AGE_ARGUMENTS);
});

test("encrypts the snapshot to each recipient through age, and returns the armored text", async () => {
  const { runner, run } = ageThatAnswers(ARMORED);

  const text = await encryptSnapshot(runner, RECIPIENTS, SNAPSHOT);

  expect(exportArgs.ageArguments).toHaveBeenCalledWith(RECIPIENTS);
  expect(run).toHaveBeenCalledWith("age", AGE_ARGUMENTS, {
    capture: true,
    inputBytes: SNAPSHOT,
  });
  expect(checks.assertArmoredAge).toHaveBeenCalledWith(ARMORED);
  expect(text).toBe(ARMORED);
});

test("refuses an incomplete snapshot before age runs, so nothing is encrypted", async () => {
  checks.assertCompleteSnapshot.mockImplementation(() => {
    throw new Error("OpenBao returned a snapshot with no raft/snapshot");
  });
  const { runner, run } = ageThatAnswers(ARMORED);

  await expect(encryptSnapshot(runner, RECIPIENTS, SNAPSHOT)).rejects.toThrow(
    "OpenBao returned a snapshot with no raft/snapshot",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a failing age run rejects with its error, and returns no text", async () => {
  const run = vi.fn().mockRejectedValue(new Error("age exited with code 1"));
  const runner: Runner = { run };

  await expect(encryptSnapshot(runner, RECIPIENTS, SNAPSHOT)).rejects.toThrow(
    "age exited with code 1",
  );
  expect(checks.assertArmoredAge).not.toHaveBeenCalled();
});

test("refuses age output that is not armored, and returns no text", async () => {
  checks.assertArmoredAge.mockImplementation(() => {
    throw new Error("age returned output that is not armored");
  });
  const { runner } = ageThatAnswers("plain bytes, not age armor");

  await expect(encryptSnapshot(runner, RECIPIENTS, SNAPSHOT)).rejects.toThrow(
    "age returned output that is not armored",
  );
});
