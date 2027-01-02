import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { runRelatedTests, type RelatedTestPorts } from "./run.js";

const HEAD = "a".repeat(40);
const ROOT = "/repo";
const CHANGED = "tools/harness/src/attached-results/record.ts";
const ESCAPE = String.fromCharCode(27);
const NO_OUTPUT: RunResult = { code: 0, stdout: "", stderr: "" };
const DIFF = "git diff --no-renames --name-only origin/main...HEAD";

interface Answers {
  diff?: RunResult;
  head?: string;
  headAfterRun?: string;
  status?: RunResult;
  statusAfterRun?: RunResult;
  test?: RunResult;
}

function portsWith(answers: Answers) {
  let statusCalls = 0;
  let headCalls = 0;
  const run = vi.fn(
    async (command: string, args: readonly string[]): Promise<RunResult> => {
      const key = [command, ...args].join(" ");
      if (key === DIFF) {
        return answers.diff ?? NO_OUTPUT;
      }
      if (key === "git status --porcelain") {
        statusCalls += 1;
        return statusCalls > 1 && answers.statusAfterRun !== undefined
          ? answers.statusAfterRun
          : (answers.status ?? NO_OUTPUT);
      }
      if (key === "git rev-parse HEAD") {
        headCalls += 1;
        const head =
          headCalls > 1 && answers.headAfterRun !== undefined
            ? answers.headAfterRun
            : (answers.head ?? HEAD);
        return { code: 0, stdout: `${head}\n`, stderr: "" };
      }
      if (command === "mise") {
        return answers.test ?? NO_OUTPUT;
      }
      throw new Error(`The test did not expect the command: ${key}`);
    },
  );
  const writeFile = vi.fn(async (_path: string, _content: string) => {});
  const ports: RelatedTestPorts = {
    runner: { run } as Runner,
    fs: { writeFile },
    root: ROOT,
    env: { PATH: "/usr/bin", KORE_ROOT: undefined },
  };
  return { ports, run, writeFile };
}

function changed(...paths: string[]): RunResult {
  return { code: 0, stdout: `${paths.join("\n")}\n`, stderr: "" };
}

function testRun(code: number, stdout: string): RunResult {
  return { code, stdout, stderr: "" };
}

describe("running the related tests of a branch", () => {
  it("runs the related tests of one changed file and writes one passed record", async () => {
    const { ports, run, writeFile } = portsWith({
      diff: changed(CHANGED),
      test: testRun(0, "      Tests  4 passed (4)\n"),
    });

    const outcome = await runRelatedTests(ports, "main");

    expect(outcome.result).toBe("passed");
    expect(outcome.commit).toBe(HEAD);
    expect(outcome.commands).toEqual([
      `KORE_CI_CHECK=true mise run test-related ${CHANGED}`,
    ]);
    expect(run).toHaveBeenCalledWith("mise", ["run", "test-related", CHANGED], {
      cwd: ROOT,
      env: { PATH: "/usr/bin", KORE_CI_CHECK: "true" },
    });
    expect(writeFile).toHaveBeenCalledTimes(1);
    const [path, content] = writeFile.mock.calls[0] ?? [];
    expect(path).toBe(`${ROOT}/.kore/report/attached-result-${HEAD}.json`);
    expect(JSON.parse(content ?? "{}")).toMatchObject({
      commit: HEAD,
      result: "passed",
    });
  });

  it("writes a failed record and reports failed when a test fails", async () => {
    const { ports, writeFile } = portsWith({
      diff: changed(CHANGED),
      test: testRun(1, "      Tests  1 failed | 3 passed (4)\n"),
    });

    const outcome = await runRelatedTests(ports, "main");

    expect(outcome.result).toBe("failed");
    expect(outcome.counts).toEqual({ passed: 3, failed: 1, skipped: 0 });
    const [, content] = writeFile.mock.calls[0] ?? [];
    expect(JSON.parse(content ?? "{}")).toMatchObject({ result: "failed" });
  });

  it("reports failed when the run ends before any test summary", async () => {
    const { ports } = portsWith({
      diff: changed(CHANGED),
      test: testRun(2, "error TS2322: Type 'string' is not assignable\n"),
    });

    const outcome = await runRelatedTests(ports, "main");

    expect(outcome.result).toBe("failed");
    expect(outcome.counts).toEqual({ passed: 0, failed: 0, skipped: 0 });
  });
});

describe("what the run names and counts", () => {
  it("runs each source file's own specs, with the CI check environment and the parent PATH", async () => {
    const { ports, run } = portsWith({
      diff: changed(CHANGED),
      test: testRun(0, "      Tests  1 passed (1)\n"),
    });

    await runRelatedTests(ports, "main");

    expect(run).toHaveBeenCalledWith("mise", ["run", "test-related", CHANGED], {
      cwd: ROOT,
      env: { PATH: "/usr/bin", KORE_CI_CHECK: "true" },
    });
  });

  it("adds up the summary line of each package and skips the color codes", async () => {
    const colored = `${ESCAPE}[1m      Tests${ESCAPE}[22m  2 passed (2)\n      Tests  1 passed (1)\n`;
    const { ports } = portsWith({
      diff: changed(CHANGED),
      test: testRun(0, colored),
    });

    const outcome = await runRelatedTests(ports, "main");

    expect(outcome.counts).toEqual({ passed: 3, failed: 0, skipped: 0 });
    expect(outcome.result).toBe("passed");
  });

  it("names every unit file of the change to the run, and no other file", async () => {
    const { ports, run } = portsWith({
      diff: changed(CHANGED, "tools/kore/src/config/a.ts"),
      test: testRun(0, "      Tests  2 passed (2)\n"),
    });

    await runRelatedTests(ports, "main");

    expect(run).toHaveBeenCalledWith(
      "mise",
      ["run", "test-related", CHANGED, "tools/kore/src/config/a.ts"],
      { cwd: ROOT, env: { PATH: "/usr/bin", KORE_CI_CHECK: "true" } },
    );
  });
});

describe("refusals", () => {
  it.each([
    ["a package file", "tools/harness/package.json"],
    ["a lockfile", "tools/harness/package-lock.json"],
    ["a vitest config", "tools/kore/vitest.config.ts"],
    ["an infra file", "infra/apps/flag.yaml"],
    ["an app file", "apps/grants/src/main/App.kt"],
    ["an integration spec", "tools/kore/integration/config/a.spec.ts"],
    ["a live spec", "tools/harness/src/attached-results/room.live.spec.ts"],
    ["a doc", "docs/index.md"],
  ])(
    "refuses a change that also names %s, and writes no record",
    async (_label, path) => {
      const { ports, run, writeFile } = portsWith({
        diff: changed(CHANGED, path),
        test: testRun(0, "      Tests  1 passed (1)\n"),
      });

      await expect(runRelatedTests(ports, "main")).rejects.toThrow(
        "does not count",
      );
      expect(run.mock.calls.map(([command]) => command)).not.toContain("mise");
      expect(writeFile).not.toHaveBeenCalled();
    },
  );

  it("refuses a change with no unit file and runs no test", async () => {
    const { ports, run, writeFile } = portsWith({
      diff: changed("docs/index.md"),
    });

    await expect(runRelatedTests(ports, "main")).rejects.toThrow(
      "No changed unit file",
    );
    expect(run.mock.calls.map(([command]) => command)).not.toContain("mise");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses when git cannot list the changed files and names the fetch", async () => {
    const { ports, run } = portsWith({
      diff: { code: 128, stdout: "", stderr: "unknown revision" },
    });

    await expect(runRelatedTests(ports, "main")).rejects.toThrow(
      "git fetch origin",
    );
    expect(run.mock.calls.map(([command]) => command)).not.toContain("mise");
  });

  it("refuses a tree with uncommitted changes and runs no test", async () => {
    const { ports, run, writeFile } = portsWith({
      diff: changed(CHANGED),
      status: {
        code: 0,
        stdout: " M tools/harness/src/attached-results/run.ts\n",
        stderr: "",
      },
    });

    await expect(runRelatedTests(ports, "main")).rejects.toThrow(
      "uncommitted changes",
    );
    expect(run.mock.calls.map(([command]) => command)).not.toContain("mise");
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("refusals during the run", () => {
  it("refuses to write a record when the tree changes during the run", async () => {
    const { ports, writeFile } = portsWith({
      diff: changed(CHANGED),
      test: testRun(0, "      Tests  1 passed (1)\n"),
      statusAfterRun: {
        code: 0,
        stdout: " M tools/harness/src/attached-results/run.ts\n",
        stderr: "",
      },
    });

    await expect(runRelatedTests(ports, "main")).rejects.toThrow(
      "uncommitted changes",
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses to write a record when HEAD moves during the run", async () => {
    const { ports, writeFile } = portsWith({
      diff: changed(CHANGED),
      test: testRun(0, "      Tests  1 passed (1)\n"),
      headAfterRun: "b".repeat(40),
    });

    await expect(runRelatedTests(ports, "main")).rejects.toThrow("HEAD moved");
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a head that is not a full commit hash", async () => {
    const { ports, writeFile } = portsWith({
      diff: changed(CHANGED),
      head: "main",
      test: testRun(0, "      Tests  1 passed (1)\n"),
    });

    await expect(runRelatedTests(ports, "main")).rejects.toThrow(
      "not a full commit hash",
    );
    expect(writeFile).not.toHaveBeenCalled();
  });
});
