import { describe, expect, it, vi } from "vitest";
import { hookCommand } from "./io.js";
import "./test-budget.js";
import {
  REPO,
  ROOT,
  one,
  runHook,
  withList,
  type RerunAnswer,
  type World,
} from "./test-budget-support.js";

vi.mock("./io.js");

const [, , handler] = vi.mocked(hookCommand).mock.calls[0] as Parameters<
  typeof hookCommand
>;

const SPEC = "tools/kore/src/security/scan.spec.ts";
const OUTPUT_PATH = `${ROOT}/tools/kore/test-results/budget-rerun.json`;
const OUTPUT = `--outputFile=${OUTPUT_PATH}`;
const RERUN = [
  "npx",
  [
    "vitest",
    "run",
    "src/security/scan.spec.ts",
    "-t",
    "scans",
    "--reporter=json",
    OUTPUT,
  ],
  { cwd: `${ROOT}/tools/kore`, env: {} },
];
const slow104 = () => [one("security/scan.spec.ts", "scans", 104)];

const rerunWith = (answer: RerunAnswer): World => ({
  ...REPO,
  rerun: () => answer,
});

const vitestReport = (fullName: string, duration: number, status = "passed") =>
  JSON.stringify({
    testResults: [
      {
        assertionResults: [
          {
            ancestorTitles: [],
            title: fullName,
            fullName,
            status,
            duration,
          },
        ],
      },
    ],
  });

describe("harness hook test-budget: rerun", () => {
  it("passes a test at 104 ms against 100 ms when its rerun is inside the budget, and warns on stdout", async () => {
    const { code, out, err, calls } = await runHook(
      handler,
      rerunWith({ code: 0, json: vitestReport("scans", 60) }),
      slow104(),
    );
    expect(code).toBe(0);
    expect(err).toBe("");
    expect(out).toContain(
      `${SPEC} > scans took 104 ms, 4 ms over the 100 ms test budget, but its rerun took 60 ms, so it passes on rerun`,
    );
    expect(calls).toContainEqual(RERUN);
  });

  it("fails a test at 104 ms when its rerun is also over the budget, naming the rerun time", async () => {
    const { code, err } = await runHook(
      handler,
      rerunWith({ code: 1, json: vitestReport("scans", 110) }),
      slow104(),
    );
    expect(code).toBe(1);
    expect(err).toBe(
      `test-budget: ${SPEC} > scans took 104 ms, 4 ms over the 100 ms test budget, and its rerun took 110 ms; mock what it imports and drop real timers and processes, so it tests one unit alone\n`,
    );
  });

  it("fails a slow test when the rerun cannot run or its output cannot be read", async () => {
    const garbage = await runHook(
      handler,
      rerunWith({ code: 1, json: "{not json" }),
      slow104(),
    );
    const missing = await runHook(handler, rerunWith({ code: 1 }), slow104());
    for (const result of [garbage, missing]) {
      expect(result.code).toBe(1);
      expect(result.err).toContain(
        `${SPEC} > scans took 104 ms, 4 ms over the 100 ms test budget;`,
      );
    }
  });

  it("still fails a real failing test: a test that fails on rerun is slow twice", async () => {
    const { code, err } = await runHook(
      handler,
      rerunWith({ code: 1, json: vitestReport("scans", 110, "failed") }),
      slow104(),
    );
    expect(code).toBe(1);
    expect(err).toContain(`${SPEC} > scans took 104 ms`);
    expect(err).toContain("its rerun took 110 ms");
  });

  it("reruns only converted specs, never a listed one", async () => {
    const listed = await runHook(
      handler,
      {
        ...withList("old.ts\n"),
        rerun: () => ({ code: 0, json: vitestReport("walks", 60) }),
      },
      [one("security/old.spec.ts", "walks", 900)],
    );
    expect(listed.calls.filter(([command]) => command === "npx")).toEqual([]);

    const converted = await runHook(
      handler,
      rerunWith({ code: 0, json: vitestReport("scans", 60) }),
      slow104(),
    );
    expect(converted.code).toBe(0);
    expect(converted.calls).toContainEqual(RERUN);
  });
});

describe("harness hook test-budget: rerun environment", () => {
  it("starts the rerun without KORE_UNIT_SHARD and keeps every other setting", async () => {
    const { code, calls } = await runHook(
      handler,
      {
        ...rerunWith({ code: 0, json: vitestReport("scans", 60) }),
        env: {
          KORE_UNIT_SHARD: "1/2",
          KORE_TEST_WORKERS: "4",
          PATH: "/usr/bin",
          UNSET: undefined,
        },
      },
      slow104(),
    );
    expect(code).toBe(0);
    const rerun = calls.find(([command]) => command === "npx");
    expect(rerun?.[2]).toEqual({
      cwd: `${ROOT}/tools/kore`,
      env: { KORE_TEST_WORKERS: "4", PATH: "/usr/bin" },
    });
  });

  it("still refuses a test that is slow alone when KORE_UNIT_SHARD is set", async () => {
    const { code, err } = await runHook(
      handler,
      {
        ...rerunWith({ code: 1, json: vitestReport("scans", 110) }),
        env: { KORE_UNIT_SHARD: "2/2", PATH: "/usr/bin" },
      },
      slow104(),
    );
    expect(code).toBe(1);
    expect(err).toBe(
      `test-budget: ${SPEC} > scans took 104 ms, 4 ms over the 100 ms test budget, and its rerun took 110 ms; mock what it imports and drop real timers and processes, so it tests one unit alone\n`,
    );
  });
});

describe("harness hook test-budget: rerun messages", () => {
  it("says the rerun left no readable time and what to check, and still fails the slow test", async () => {
    const { code, err } = await runHook(
      handler,
      rerunWith({ code: 0 }),
      slow104(),
    );
    expect(code).toBe(1);
    expect(err).toBe(
      `test-budget: ${SPEC} > scans took 104 ms, 4 ms over the 100 ms test budget; its rerun left no readable time; check npx vitest runs in the package\n`,
    );
  });
});

describe("harness hook test-budget: rerun limits", () => {
  it("fails a slow test whose rerun writes no output, even when an earlier run left a passing file", async () => {
    const { code, err } = await runHook(
      handler,
      {
        files: { ...REPO.files, [OUTPUT_PATH]: vitestReport("scans", 60) },
        rerun: () => ({ code: 0 }),
      },
      slow104(),
    );
    expect(code).toBe(1);
    expect(err).toContain(
      `${SPEC} > scans took 104 ms, 4 ms over the 100 ms test budget;`,
    );
    expect(err).not.toContain("rerun took");
  });

  it("reruns the five slowest slow tests and fails the sixth with no rerun", async () => {
    const titles = ["t1", "t2", "t3", "t4", "t5", "t6"];
    const specs = [
      {
        path: "security/scan.spec.ts",
        cases: titles.map((title, i) => ({ title, duration: 101 + i })),
      },
    ];
    const { code, err, calls } = await runHook(
      handler,
      {
        ...REPO,
        rerun: (args) => ({
          code: 0,
          json: vitestReport(args[args.indexOf("-t") + 1] ?? "", 60),
        }),
      },
      specs,
    );
    expect(calls.filter(([command]) => command === "npx")).toHaveLength(5);
    expect(code).toBe(1);
    expect(err).toBe(
      `test-budget: ${SPEC} > t1 took 101 ms, 1 ms over the 100 ms test budget; not rerun, because only the five slowest slow tests are rerun; mock what it imports and drop real timers and processes, so it tests one unit alone (ADR 0098)\n`,
    );
  });
});

const NESTED = "outer block > inner block > slow case";
const NESTED_REPORT_MS = 128.895036;
const NESTED_RERUN_FAST =
  '{"numTotalTestSuites":3,"numPassedTestSuites":3,"numFailedTestSuites":0,"numPendingTestSuites":0,"numTotalTests":1,"numPassedTests":1,"numFailedTests":0,"numPendingTests":0,"numTodoTests":0,"snapshot":{"added":0,"failure":false,"filesAdded":0,"filesRemoved":0,"filesRemovedList":[],"filesUnmatched":0,"filesUpdated":0,"matched":0,"total":0,"unchecked":0,"uncheckedKeysByFile":[],"unmatched":0,"updated":0,"didUpdate":false},"startTime":1798143490894,"success":true,"testResults":[{"assertionResults":[{"ancestorTitles":["outer block","inner block"],"fullName":"outer block inner block slow case","status":"passed","title":"slow case","duration":8.75753199999997,"failureMessages":[],"meta":{},"tags":[],"benchmarks":[]}],"startTime":1798143491182,"endTime":1798143491190.7576,"status":"passed","message":"","name":"/home/agent/development/corekraft/kore/.claude/worktrees/unit-shards/tools/harness/src/hook/zz-capture-9085.spec.ts"}]}';
const NESTED_RERUN_SLOW =
  '{"numTotalTestSuites":3,"numPassedTestSuites":3,"numFailedTestSuites":0,"numPendingTestSuites":0,"numTotalTests":1,"numPassedTests":1,"numFailedTests":0,"numPendingTests":0,"numTodoTests":0,"snapshot":{"added":0,"failure":false,"filesAdded":0,"filesRemoved":0,"filesRemovedList":[],"filesUnmatched":0,"filesUpdated":0,"matched":0,"total":0,"unchecked":0,"uncheckedKeysByFile":[],"unmatched":0,"updated":0,"didUpdate":false},"startTime":1798143492643,"success":true,"testResults":[{"assertionResults":[{"ancestorTitles":["outer block","inner block"],"fullName":"outer block inner block slow case","status":"passed","title":"slow case","duration":125.93421399999988,"failureMessages":[],"meta":{},"tags":[],"benchmarks":[]}],"startTime":1798143492946,"endTime":1798143493071.9343,"status":"passed","message":"","name":"/home/agent/development/corekraft/kore/.claude/worktrees/unit-shards/tools/harness/src/hook/zz-capture-9085.spec.ts"}]}';
const nestedRerun = [
  "npx",
  [
    "vitest",
    "run",
    "src/security/scan.spec.ts",
    "-t",
    NESTED,
    "--reporter=json",
    OUTPUT,
  ],
  { cwd: `${ROOT}/tools/kore`, env: {} },
];

describe("harness hook test-budget: rerun of a test in a describe block", () => {
  it("passes a slow nested test whose rerun is inside the budget, reading its time from the rerun's report", async () => {
    const { code, err, out, calls } = await runHook(
      handler,
      rerunWith({ code: 0, json: NESTED_RERUN_FAST }),
      [one("security/scan.spec.ts", NESTED, NESTED_REPORT_MS)],
    );
    expect(code).toBe(0);
    expect(err).toBe("");
    expect(out).toContain(
      `${SPEC} > ${NESTED} took 129 ms, 29 ms over the 100 ms test budget, but its rerun took 9 ms, so it passes on rerun`,
    );
    expect(calls).toContainEqual(nestedRerun);
  });

  it("still fails a slow nested test whose rerun is also over the budget, naming the rerun time", async () => {
    const { code, err } = await runHook(
      handler,
      rerunWith({ code: 0, json: NESTED_RERUN_SLOW }),
      [one("security/scan.spec.ts", NESTED, NESTED_REPORT_MS)],
    );
    expect(code).toBe(1);
    expect(err).toContain(`${SPEC} > ${NESTED} took 129 ms`);
    expect(err).toContain("its rerun took 126 ms");
  });
});
