import { expect, test } from "vitest";
import { toolBudgetMs, wholeRunBudgetMs } from "./image-scan-budget.js";
import { readDatabase, scanTarget } from "./image-scan-runner.js";
import {
  dbJson,
  fakeDeps,
  grypeWithFinding,
  ok,
  reference,
  took,
} from "./image-scan.fixtures.js";

const githubRun = (id: string, attempt: string) => ({
  GITHUB_RUN_ID: id,
  GITHUB_RUN_ATTEMPT: attempt,
});
const fix = (path: string) =>
  `Delete ${path} or use a new output folder, then scan again.`;

test("keeps the time that the commands of the job used, and the run, in the output folder", () => {
  const deps = fakeDeps({
    syft: took(60_000, ok()),
    grype: took(30_000, ok(grypeWithFinding)),
  });
  scanTarget(deps, { name: "reference", reference, outDir: "out" });
  expect(deps.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ runId: "process-1000", usedMs: 90_000 }),
  );
});

test("names the run by its GitHub run id and attempt when both are set", () => {
  const deps = fakeDeps({
    syft: took(60_000, ok()),
    environment: githubRun("42", "2"),
  });
  scanTarget(deps, { name: "reference", reference, outDir: "out" });
  expect(deps.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ runId: "github-42-2", usedMs: 60_000 }),
  );
});

test("caps each tool at 5 minutes and the eight scans of one run at 8 minutes, under the 30 minute job", () => {
  expect(toolBudgetMs).toBe(5 * 60_000);
  expect(wholeRunBudgetMs).toBe(8 * 60_000);
  expect(wholeRunBudgetMs).toBeLessThan(30 * 60_000);
});

test("two steps of one job share the budget", () => {
  const first = fakeDeps({
    syft: took(6 * 60_000, ok()),
    environment: githubRun("42", "1"),
  });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({
    written: first.written,
    environment: githubRun("42", "1"),
  });
  scanTarget(later, { name: "reference", reference, outDir: "out" });
  expect(later.calls.map((call) => call.options.timeoutMs)).toEqual([
    2 * 60_000,
    2 * 60_000,
  ]);
});

test("a second run in the same folder gets the full budget", () => {
  const first = fakeDeps({
    syft: took(8 * 60_000, ok()),
    environment: githubRun("42", "1"),
  });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const second = fakeDeps({
    written: first.written,
    environment: githubRun("43", "1"),
  });
  scanTarget(second, { name: "reference", reference, outDir: "out" });
  expect(second.calls.map((call) => call.options.timeoutMs)).toEqual([
    5 * 60_000,
    5 * 60_000,
  ]);
});

test("a run without GitHub variables gets the full budget when its process id differs", () => {
  const first = fakeDeps({ syft: took(8 * 60_000, ok()), processId: 100 });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const second = fakeDeps({ written: first.written, processId: 200 });
  scanTarget(second, { name: "reference", reference, outDir: "out" });
  expect(second.calls.map((call) => call.options.timeoutMs)).toEqual([
    5 * 60_000,
    5 * 60_000,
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
    JSON.stringify({ runId: "process-1000", usedMs: 60_000 }),
  );
});

test("does not start a command of a later step once the budget is used up, and names the fix", () => {
  const first = fakeDeps({ syft: took(8 * 60_000, ok()) });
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
    `The scan budget of the job is used up before Syft starts. The time used is kept in out/scan-budget.json. ${fix("out/scan-budget.json")}`,
  );
});

test("names the budget file and the fix when the file that keeps the time used cannot be read", () => {
  const scan = scanTarget(
    fakeDeps({
      written: { "out/scan-budget.json": "not json" },
    }),
    { name: "reference", reference, outDir: "out" },
  );
  expect(scan.cause).toBe("scan incomplete");
  expect(scan.problem).toBe(
    `The scan budget file out/scan-budget.json cannot be read. ${fix("out/scan-budget.json")}`,
  );
});

test("does not start grype db status once the budget is used up, and names the fix", () => {
  const first = fakeDeps({ syft: took(8 * 60_000, ok()) });
  scanTarget(first, { name: "reference", reference, outDir: "out" });
  const later = fakeDeps({ written: first.written });
  const database = readDatabase(later, "out");
  expect(later.calls).toEqual([]);
  expect(database.cause).toBe("scan incomplete");
  expect(database.problem).toBe(
    `The scan budget of the job is used up before grype db status starts. The time used is kept in out/scan-budget.json. ${fix("out/scan-budget.json")}`,
  );
});

test("the database check spends its time from the shared budget", () => {
  const deps = fakeDeps({ db: took(30_000, ok(dbJson)) });
  readDatabase(deps, "out");
  expect(deps.written["out/scan-budget.json"]).toBe(
    JSON.stringify({ runId: "process-1000", usedMs: 30_000 }),
  );
});
