import { expect, test } from "vitest";
import { readDatabase, scanTarget } from "./image-scan-runner.js";
import {
  dbJson,
  fakeDeps,
  grypeWithFinding,
  ok,
  reference,
  took,
} from "./image-scan.fixtures.js";

test("keeps the time that the commands of the job used in the output folder", () => {
  const deps = fakeDeps({
    syft: took(60_000, ok()),
    grype: took(30_000, ok(grypeWithFinding)),
  });
  scanTarget(deps, { name: "reference", reference, outDir: "out" });
  expect(deps.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ usedMs: 90_000 }),
  );
});

test("gives a command the smaller of five minutes and the time that remains in the budget", () => {
  const first = fakeDeps({ syft: took(8 * 60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  scanTarget(later, { name: "reference", reference, outDir: "out" });
  expect(later.calls.map((call) => call.options.timeoutMs)).toEqual([
    2 * 60_000,
    2 * 60_000,
  ]);
});
test("a long pause between two scans uses no budget", () => {
  const first = fakeDeps({ syft: took(60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  scanTarget(later, { name: "reference", reference, outDir: "out" });
  expect(later.calls.map((call) => call.options.timeoutMs)).toEqual([
    5 * 60 * 1000,
    5 * 60 * 1000,
  ]);
  expect(later.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ usedMs: 60_000 }),
  );
});

test("does not start a command of a later scan once the budget is used up", () => {
  const first = fakeDeps({ syft: took(10 * 60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  const scan = scanTarget(later, {
    name: "reference",
    reference,
    outDir: "out",
  });
  expect(later.calls).toEqual([]);
  expect(scan.status).toBe("incomplete");
  expect(scan.cause).toBe("scan incomplete");
  expect(scan.problem).toBe(
    "The scan budget of the job is used up before Syft starts. The time used is kept in out/scan-budget.json.",
  );
});

test("names the budget file when the file that keeps the time used cannot be read", () => {
  const scan = scanTarget(
    fakeDeps({
      written: { "out/scan-budget.json": "not json" },
    }),
    { name: "reference", reference, outDir: "out" },
  );
  expect(scan.cause).toBe("scan incomplete");
  expect(scan.problem).toBe(
    "The scan budget file out/scan-budget.json cannot be read.",
  );
});

test("does not start grype db status once the budget is used up", () => {
  const first = fakeDeps({ syft: took(10 * 60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  const database = readDatabase(later, "out");
  expect(later.calls).toEqual([]);
  expect(database.cause).toBe("scan incomplete");
  expect(database.problem).toBe(
    "The scan budget of the job is used up before grype db status starts. The time used is kept in out/scan-budget.json.",
  );
});

test("the database check spends its time from the shared budget", () => {
  const deps = fakeDeps({ db: took(30_000, ok(dbJson)) });
  readDatabase(deps, "out");
  expect(deps.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ usedMs: 30_000 }),
  );
});
