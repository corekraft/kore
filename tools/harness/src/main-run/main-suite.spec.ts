import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const MAIN_SUITE = new URL(
  "../../../../.github/workflows/main-suite.yml",
  import.meta.url,
);

type Job = {
  needs?: string | string[];
  uses?: string;
  with?: Record<string, unknown>;
  permissions?: unknown;
};
type Workflow = {
  on: Record<string, unknown>;
  permissions: unknown;
  jobs: Record<string, Job>;
};

const workflow = parse(readFileSync(MAIN_SUITE, "utf8")) as Workflow;

describe("main-suite.yml, which runs the check set on one commit of main", () => {
  it("starts only from a dispatch that names a commit", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    expect(workflow.on.workflow_dispatch).toEqual({
      inputs: {
        commit: {
          description: expect.any(String),
          required: true,
          type: "string",
        },
      },
    });
  });

  it("calls check.yml at the commit that the dispatch names", () => {
    expect(workflow.jobs.check?.uses).toBe("./.github/workflows/check.yml");
    expect(workflow.jobs.check?.with).toEqual({ sha: "${{ inputs.commit }}" });
  });

  it("runs the refusal of a commit that is not on main before check", () => {
    expect(workflow.jobs.check?.needs).toBe("accept-commit");
    expect(workflow.jobs["accept-commit"]).toBeDefined();
  });

  it("grants only read permissions", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
  });
});
