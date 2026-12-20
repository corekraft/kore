import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  readWorkflows,
  readWorkflowsAt,
  reportCuts,
  type WorkflowFile,
} from "./run-measure-cuts.js";

const file = (name: string, lines: string[]): WorkflowFile => ({
  name,
  text: `${lines.join("\n")}\n`,
});

const CHECK = file("check.yml", [
  "name: check",
  "on:",
  "  pull_request:",
  "  push:",
  "    branches: [main]",
  "jobs:",
  "  changes:",
  "    runs-on: ubuntu-latest",
  "  unit-kore:",
  "    needs: changes",
  "    if: needs.changes.outputs.kore_unit == 'true'",
  "    runs-on: ubuntu-latest",
  "  check:",
  "    needs: [changes, unit-kore]",
  "    if: always()",
  "    runs-on: ubuntu-latest",
]);

const INTEGRATION = file("integration.yml", [
  "name: integration",
  "on:",
  "  pull_request:",
  "concurrency:",
  "  group: integration-${{ github.ref }}",
  "  cancel-in-progress: true",
  "jobs:",
  "  integration:",
  "    runs-on: ubuntu-latest",
]);

const PUBLISHED = file("published-ports.yml", [
  "name: published-ports",
  "on:",
  "  pull_request:",
  "    paths:",
  "      - infra/hosts/vps/**",
  "jobs:",
  "  publish:",
  "    runs-on: ubuntu-latest",
]);

const DECLARATION = file("pr-declaration.yml", [
  "name: pr-declaration",
  "on:",
  "  pull_request:",
  "    types: [opened, edited, synchronize, reopened]",
  "jobs:",
  "  pr-declaration:",
  "    runs-on: ubuntu-latest",
]);

const RELEASE = file("release.yaml", [
  "name: release",
  "on:",
  "  push:",
  "    branches: [main]",
  "jobs:",
  "  release:",
  "    runs-on: ubuntu-latest",
]);

const ALL = [CHECK, INTEGRATION, PUBLISHED, DECLARATION, RELEASE];

const reportOf = (files: WorkflowFile[]) => {
  const got = readWorkflows(files);
  if (!got.ok) {
    throw new Error(got.message);
  }
  return reportCuts(got.value);
};

describe("reportCuts: the workflows that cancel a superseded pull request head", () => {
  it("lists each pull request workflow with no concurrency group that cancels in progress", () => {
    expect(reportOf(ALL).withoutCancel).toEqual([
      "check.yml",
      "pr-declaration.yml",
      "published-ports.yml",
    ]);
  });

  it("counts a concurrency group set on one job as cancelling superseded heads", () => {
    const jobLevel = file("app-check.yml", [
      "name: app-check",
      "on:",
      "  pull_request:",
      "jobs:",
      "  app:",
      "    runs-on: ubuntu-latest",
      "    concurrency:",
      "      group: app-${{ github.ref }}",
      "      cancel-in-progress: true",
    ]);
    expect(reportOf([jobLevel]).withoutCancel).toEqual([]);
  });
});

describe("reportCuts: the workflows that run when the changed paths cannot affect them", () => {
  it("lists each pull request workflow without a paths filter, with its jobs that no changes gate holds back", () => {
    expect(reportOf(ALL).unfiltered).toEqual([
      {
        workflow: "check.yml",
        ungated: ["changes", "check"],
        gated: ["unit-kore"],
      },
      {
        workflow: "integration.yml",
        ungated: ["integration"],
        gated: [],
      },
      {
        workflow: "pr-declaration.yml",
        ungated: ["pr-declaration"],
        gated: [],
      },
    ]);
  });

  it("lists the pull request workflows that filter by path", () => {
    expect(reportOf(ALL).pathFiltered).toEqual(["published-ports.yml"]);
  });

  it("leaves out a workflow that runs only on push", () => {
    const report = reportOf([RELEASE]);
    expect(report).toEqual({
      withoutCancel: [],
      unfiltered: [],
      pathFiltered: [],
      pullRequestTypes: {},
    });
  });
});

describe("reportCuts: the pull request types of each pull request workflow", () => {
  it("gives the types that pr-declaration.yml names, in the order it names them", () => {
    expect(reportOf(ALL).pullRequestTypes["pr-declaration.yml"]).toEqual([
      "opened",
      "edited",
      "synchronize",
      "reopened",
    ]);
  });

  it("gives GitHub's default types when a pull request trigger names none", () => {
    expect(reportOf(ALL).pullRequestTypes["check.yml"]).toEqual([
      "opened",
      "synchronize",
      "reopened",
    ]);
  });
});

describe("readWorkflows: refusals", () => {
  it("refuses a workflow file that is not valid YAML, and names the file", () => {
    const broken = file("broken.yml", ["on: [", "  pull_request"]);
    expect(readWorkflows([broken])).toEqual({
      ok: false,
      message: expect.stringContaining("broken.yml"),
    });
  });
});

describe("readWorkflowsAt: the workflow files of a ref, read with git only", () => {
  const answer = (args: readonly string[]): RunResult => {
    if (args[0] === "ls-tree") {
      return {
        stdout: ALL.map((item) => `.github/workflows/${item.name}\n`).join(""),
        stderr: "",
        code: 0,
      };
    }
    const path = (args[1] ?? "").split(":")[1] ?? "";
    const found = ALL.find((item) => path.endsWith(item.name));
    return { stdout: found?.text ?? "", stderr: "", code: 0 };
  };

  it("reads each workflow file of the ref, and makes no gh call", async () => {
    const runner = vi.fn<Runner["run"]>((_command, args) =>
      Promise.resolve(answer(args)),
    );
    const got = await readWorkflowsAt({ run: runner }, "origin/main");
    expect(got).toEqual({
      ok: true,
      value: expect.arrayContaining([
        expect.objectContaining({ name: "check.yml" }),
      ]),
    });
    for (const [command] of runner.mock.calls) {
      expect(command).toBe("git");
    }
  });

  it("refuses when git cannot list the workflows, and says how to fetch origin main", async () => {
    const runner = vi.fn<Runner["run"]>(() =>
      Promise.resolve({
        stdout: "",
        stderr: "fatal: Not a valid object name origin/main",
        code: 128,
      }),
    );
    expect(await readWorkflowsAt({ run: runner }, "origin/main")).toEqual({
      ok: false,
      message: expect.stringContaining("git fetch origin main"),
    });
  });
});
