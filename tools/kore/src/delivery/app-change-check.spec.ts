import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { safetyPatternFailures } from "./app-eval.js";
import { checkAppChange } from "./app-change-check.js";
import type { AppSource } from "./app-source.js";
import { plaintextFailures } from "./plaintext-scan.js";

vi.mock("./app-eval.js");
vi.mock("./plaintext-scan.js");

const source = {} as AppSource;
const runner = { run: vi.fn() } as unknown as Runner;
const scan = { runner, dir: "/work/leads" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(safetyPatternFailures).mockResolvedValue([]);
  vi.mocked(plaintextFailures).mockResolvedValue([]);
});

test("a change with no finding and a pattern the gate accepts passes", async () => {
  expect(
    await checkAppChange(source, {
      identitySource: false,
      plaintextScan: scan,
    }),
  ).toEqual({ verdict: "pass", failures: [] });
});

test("a plaintext finding fails the change and names its file and line", async () => {
  vi.mocked(plaintextFailures).mockResolvedValue([
    "src/test/kotlin/RedactionTest.kt:12: private-key",
  ]);
  expect(
    await checkAppChange(source, {
      identitySource: false,
      plaintextScan: scan,
    }),
  ).toEqual({
    verdict: "fail",
    failures: ["src/test/kotlin/RedactionTest.kt:12: private-key"],
  });
});

test("the plaintext scan runs the same scan code the images job runs, on the same source", async () => {
  await checkAppChange(source, { identitySource: false, plaintextScan: scan });
  expect(plaintextFailures).toHaveBeenCalledWith(source, scan);
});

test("with no plaintext scan input the scan is skipped and a clean pattern passes", async () => {
  expect(await checkAppChange(source, { identitySource: false })).toEqual({
    verdict: "pass",
    failures: [],
  });
  expect(plaintextFailures).not.toHaveBeenCalled();
});

test("a commit the safety-pattern gate refuses fails the change and the failure names the commit", async () => {
  vi.mocked(safetyPatternFailures).mockResolvedValue([
    "commit 1234567 (feat: add a migration): a migration under migrations/ needs Safety-pattern: expand-contract",
  ]);
  const report = await checkAppChange(source, {
    identitySource: true,
    plaintextScan: scan,
  });
  expect(report.verdict).toBe("fail");
  expect(report.failures[0]).toContain("commit 1234567");
  expect(safetyPatternFailures).toHaveBeenCalledWith(source, {
    identitySource: true,
  });
});

test("both kinds of failure are reported together, safety pattern first", async () => {
  vi.mocked(safetyPatternFailures).mockResolvedValue([
    "commit abc: no trailer",
  ]);
  vi.mocked(plaintextFailures).mockResolvedValue(["a.txt:1: private-key"]);
  expect(
    await checkAppChange(source, {
      identitySource: false,
      plaintextScan: scan,
    }),
  ).toEqual({
    verdict: "fail",
    failures: ["commit abc: no trailer", "a.txt:1: private-key"],
  });
});
