import { describe, expect, it } from "vitest";
import { add, file } from "./tooling.fixtures.js";
import { isTooling } from "./tooling.js";
import type { ChangedFile } from "./diff.js";

const WORKFLOW = ".github/workflows/outside-check.yml";

const created = (path: string, lines: string[]): ChangedFile => ({
  ...file(path, [lines.map(add)]),
  status: "added",
});

describe("isTooling: a new dispatch-only workflow", () => {
  it("accepts a workflow whose on block names workflow_dispatch alone", () => {
    expect(
      isTooling(
        created(WORKFLOW, [
          "name: Outside check",
          "on:",
          "  workflow_dispatch:",
          "jobs:",
          "  check:",
          "    runs-on: ubuntu-latest",
        ]),
      ),
    ).toBe(true);
  });

  it("accepts a workflow whose inline on block is workflow_dispatch", () => {
    expect(
      isTooling(created(WORKFLOW, ["on: workflow_dispatch", "jobs:"])),
    ).toBe(true);
  });

  it("accepts a workflow whose inline on block is a flow list of workflow_dispatch", () => {
    expect(
      isTooling(created(WORKFLOW, ["on: [workflow_dispatch]", "jobs:"])),
    ).toBe(true);
  });

  it("accepts a workflow whose inline on block has a trailing comment", () => {
    expect(
      isTooling(
        created(WORKFLOW, ["on: workflow_dispatch # run by hand", "jobs:"]),
      ),
    ).toBe(true);
  });

  it("accepts a workflow whose on block has a commented-out trigger", () => {
    expect(
      isTooling(
        created(WORKFLOW, [
          "on:",
          "  workflow_dispatch:",
          "  # push:",
          "jobs:",
        ]),
      ),
    ).toBe(true);
  });

  it("accepts a workflow whose dispatch inputs name a push key", () => {
    expect(
      isTooling(
        created(WORKFLOW, [
          "on:",
          "  workflow_dispatch:",
          "    inputs:",
          "      push:",
          "        type: boolean",
          "jobs:",
        ]),
      ),
    ).toBe(true);
  });

  it("accepts a dispatch-only workflow written as a .yaml file", () => {
    expect(
      isTooling(
        created(".github/workflows/outside-check.yaml", [
          "on:",
          "  workflow_dispatch:",
          "jobs:",
        ]),
      ),
    ).toBe(true);
  });
});

describe("isTooling: a workflow with another trigger", () => {
  it.each([
    "push",
    "pull_request",
    "pull_request_target",
    "schedule",
    "workflow_run",
    "repository_dispatch",
    "workflow_call",
  ])("refuses a workflow whose on block also names %s", (trigger) => {
    expect(
      isTooling(
        created(WORKFLOW, [
          "on:",
          "  workflow_dispatch:",
          `  ${trigger}:`,
          "jobs:",
        ]),
      ),
    ).toBe(false);
  });

  it.each([
    "push",
    "pull_request",
    "pull_request_target",
    "schedule",
    "workflow_run",
  ])(
    "refuses a workflow whose on block names %s before workflow_dispatch",
    (trigger) => {
      expect(
        isTooling(
          created(WORKFLOW, [
            "on:",
            `  ${trigger}:`,
            "  workflow_dispatch:",
            "jobs:",
          ]),
        ),
      ).toBe(false);
    },
  );

  it("refuses a workflow whose inline on block is push", () => {
    expect(isTooling(created(WORKFLOW, ["on: push", "jobs:"]))).toBe(false);
  });

  it("refuses a workflow whose flow list also names push", () => {
    expect(
      isTooling(created(WORKFLOW, ["on: [workflow_dispatch, push]", "jobs:"])),
    ).toBe(false);
  });

  it("refuses a workflow whose block item list names push", () => {
    expect(
      isTooling(
        created(WORKFLOW, [
          "on:",
          "  - workflow_dispatch",
          "  - push",
          "jobs:",
        ]),
      ),
    ).toBe(false);
  });
});

describe("isTooling: a workflow the diff cannot prove dispatch-only", () => {
  it("refuses a new workflow with no on block", () => {
    expect(isTooling(created(WORKFLOW, ["name: Outside check", "jobs:"]))).toBe(
      false,
    );
  });

  it("refuses a new workflow whose on block names no trigger", () => {
    expect(isTooling(created(WORKFLOW, ["on:", "jobs:"]))).toBe(false);
  });

  it("refuses a new workflow with two on blocks", () => {
    expect(
      isTooling(
        created(WORKFLOW, [
          "on:",
          "  workflow_dispatch:",
          "on:",
          "  workflow_dispatch:",
        ]),
      ),
    ).toBe(false);
  });

  it("refuses a changed workflow whose on block the diff does not show in full", () => {
    expect(
      isTooling(file(WORKFLOW, [[add("on:"), add("  workflow_dispatch:")]])),
    ).toBe(false);
  });

  it.each([
    "docs/.github/workflows/outside-check.yml",
    ".github/workflows/nested/outside-check.yml",
    ".github/workflows/outside-check.yml.bak",
    ".github/workflows/outside-check.json",
  ])(
    "refuses a dispatch-only file at %s: only a top-level workflow counts",
    (path) => {
      expect(
        isTooling(created(path, ["on:", "  workflow_dispatch:", "jobs:"])),
      ).toBe(false);
    },
  );
});
