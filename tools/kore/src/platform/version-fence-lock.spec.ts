import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import { readLockRecord } from "./version-fence-lock.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));
vi.mock("./release-lock.js", () => ({
  describeSigners: () => "release automation",
}));

const LOCK_PATH = "/checkout/platform-charts.lock.json";
const TAGGED_SIGNER =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.72.0";
const MAIN_SIGNER =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/heads/main";

function digestOf(text: string): string {
  return `sha256:${createHash("sha256").update(text).digest("hex")}`;
}

function lockText(signers: readonly string[]): string {
  return JSON.stringify({
    version: 1,
    authorizedSigners: signers,
    entries: {},
  });
}

test("reads the digest, the asset name, the signer and the release tag of a lock", async () => {
  const text = lockText([TAGGED_SIGNER]);
  vi.mocked(readFile).mockResolvedValue(text as never);
  await expect(readLockRecord(LOCK_PATH)).resolves.toEqual({
    entry: {
      asset: "platform-charts.lock.json",
      digest: digestOf(text),
      signer: "release automation",
    },
    tag: "v0.72.0",
  });
});

test("reads no release tag from a lock whose signer names a branch, not a tag", async () => {
  vi.mocked(readFile).mockResolvedValue(lockText([MAIN_SIGNER]) as never);
  const record = await readLockRecord(LOCK_PATH);
  expect(record.tag).toBeUndefined();
});

test("refuses a lock that cannot be read, and names the lock path and the fix", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error(`ENOENT: no such file ${LOCK_PATH}`), {
      code: "ENOENT",
    }),
  );
  const message = await readLockRecord(LOCK_PATH).then(
    () => "",
    (error: Error) => error.message,
  );
  expect(message).toBe(
    `the lock ${LOCK_PATH} is unreadable: ENOENT: no such file ${LOCK_PATH}. platform up cannot record the version without it. Pass the platform-charts.lock.json attached to the release, then rerun platform up.`,
  );
});

test("refuses a lock that is not JSON, and names the lock path and the fix", async () => {
  vi.mocked(readFile).mockResolvedValue("this is not json" as never);
  const message = await readLockRecord(LOCK_PATH).then(
    () => "",
    (error: Error) => error.message,
  );
  expect(message).toContain(
    `the lock ${LOCK_PATH} is not JSON, so platform up cannot record its digest:`,
  );
  expect(message).toContain(
    "Pass the platform-charts.lock.json attached to the release, then rerun platform up.",
  );
});
