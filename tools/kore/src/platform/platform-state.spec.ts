import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { lastRolledOutTag, writePlatformState } from "./platform-state.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("node:path");

const repository = fakeRepository({
  name: "local",
  kubeContext: "k3d-kore-local",
});

beforeEach(() => {
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-14T08:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

test("the platform state is written to the environment's file under the repository's state directory", async () => {
  await writePlatformState(repository, "ready");
  expect(mkdir).toHaveBeenCalledWith("/repo/.kore/state", { recursive: true });
  expect(writeFile).toHaveBeenCalledWith(
    "/repo/.kore/state/local.json",
    expect.any(String),
  );
});

test("the platform state records the environment, its context, the status and the time it was reconciled", async () => {
  await writePlatformState(repository, "ready");
  expect(writeFile).toHaveBeenCalledWith(
    "/repo/.kore/state/local.json",
    `{
  "environment": "local",
  "context": "k3d-kore-local",
  "status": "ready",
  "reconciledAt": "2026-11-14T08:00:00.000Z"
}`,
  );
});

test("the state directory exists before the state file is written", async () => {
  await writePlatformState(repository, "degraded");
  expect(vi.mocked(mkdir).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(writeFile).mock.invocationCallOrder[0]!,
  );
});

test("a failed directory create stops the write and reports the failure", async () => {
  vi.mocked(mkdir).mockRejectedValueOnce(new Error("EACCES: state"));
  await expect(writePlatformState(repository, "ready")).rejects.toThrow(
    "EACCES: state",
  );
  expect(writeFile).not.toHaveBeenCalled();
});

test("a rollout records its tag in the environment's state file beside the status", async () => {
  await writePlatformState(repository, "ready", "v1.4.0");
  expect(writeFile).toHaveBeenCalledWith(
    "/repo/.kore/state/local.json",
    expect.stringContaining('"rolledOutTag": "v1.4.0"'),
  );
});

test("a state file without a tag, and a write without a tag, carry no rolledOutTag key", async () => {
  await writePlatformState(repository, "ready");
  expect(vi.mocked(writeFile).mock.calls[0]?.[1]).not.toContain("rolledOutTag");
});

test("the last rolled-out tag is read from the environment's state file", async () => {
  vi.mocked(readFile).mockResolvedValueOnce(
    '{"environment":"local","status":"ready","rolledOutTag":"v1.4.0"}',
  );
  expect(await lastRolledOutTag(repository)).toBe("v1.4.0");
  expect(readFile).toHaveBeenCalledWith("/repo/.kore/state/local.json", "utf8");
});

test("no state file means no rolled-out tag, so the gate has no BEFORE to read", async () => {
  vi.mocked(readFile).mockRejectedValueOnce(
    Object.assign(new Error("ENOENT: state"), { code: "ENOENT" }),
  );
  expect(await lastRolledOutTag(repository)).toBeUndefined();
});

test("a state file with no tag, or text that is not JSON, means no rolled-out tag", async () => {
  vi.mocked(readFile).mockResolvedValueOnce('{"status":"ready"}');
  expect(await lastRolledOutTag(repository)).toBeUndefined();
  vi.mocked(readFile).mockResolvedValueOnce("not json");
  expect(await lastRolledOutTag(repository)).toBeUndefined();
});

test("a state file that cannot be read for another reason is rethrown, not read as no tag", async () => {
  const error = Object.assign(new Error("EIO: state"), { code: "EIO" });
  vi.mocked(readFile).mockRejectedValueOnce(error);
  await expect(lastRolledOutTag(repository)).rejects.toBe(error);
});
