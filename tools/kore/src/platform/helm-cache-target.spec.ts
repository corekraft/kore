import { readFileSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { cachedChartTarget } from "./helm-cache-target.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("node:fs", () => ({ readFileSync: vi.fn() }));

const read = vi.mocked(readFileSync);
const repository = fakeRepository({}, "/repo");

function fileError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

beforeEach(() => {
  read.mockReset();
});

test("cachedChartTarget rethrows a lock read error other than a missing file, so the real cause reaches the operator", () => {
  const denied = fileError("EACCES");
  read.mockImplementation(() => {
    throw denied;
  });
  expect(() =>
    cachedChartTarget(repository, fakeComponent(), "/cache"),
  ).toThrow(denied);
});

test("cachedChartTarget names the git command that restores the lock file when it is missing", () => {
  read.mockImplementation(() => {
    throw fileError("ENOENT");
  });
  expect(() =>
    cachedChartTarget(repository, fakeComponent(), "/cache"),
  ).toThrow(
    "infra/catalog/chart-cache.lock.json not found. It is committed with the catalog: restore it with `git checkout -- infra/catalog/chart-cache.lock.json`.",
  );
});

test("cachedChartTarget names the restore command when the lock file is not valid JSON", () => {
  read.mockReturnValue("not valid json {");
  expect(() =>
    cachedChartTarget(repository, fakeComponent(), "/cache"),
  ).toThrow(
    "infra/catalog/chart-cache.lock.json is not valid JSON. Run `git checkout -- infra/catalog/chart-cache.lock.json` to restore it.",
  );
});
