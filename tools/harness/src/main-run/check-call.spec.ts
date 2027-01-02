import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const CHECK_WORKFLOW = new URL(
  "../../../../.github/workflows/check.yml",
  import.meta.url,
);
const NAMED_OR_HEAD_SHA = "${{ inputs.sha || github.sha }}";

type Step = {
  uses?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
};
type Workflow = {
  on: Record<string, unknown>;
  permissions: unknown;
  jobs: Record<string, { steps?: Step[] }>;
};

const workflow = parse(readFileSync(CHECK_WORKFLOW, "utf8")) as Workflow;
const steps = Object.values(workflow.jobs).flatMap((job) => job.steps ?? []);
const checkouts = steps.filter((step) =>
  step.uses?.startsWith("actions/checkout@"),
);
const rangeSteps = steps.filter(
  (step) => step.env !== undefined && "SHA" in step.env,
);

describe("check.yml when a caller names a commit", () => {
  it("takes the commit from an optional sha input that defaults to empty", () => {
    expect(workflow.on.workflow_call).toEqual({
      inputs: {
        sha: {
          description: expect.any(String),
          required: false,
          default: "",
          type: "string",
        },
      },
    });
  });

  it("checks out the named commit in each checkout, and github.sha when none is named", () => {
    expect(checkouts).not.toHaveLength(0);
    expect(checkouts.map((step) => step.with?.ref)).toEqual(
      checkouts.map(() => NAMED_OR_HEAD_SHA),
    );
  });

  it("ranges the change from the named commit in each range step, and github.sha when none is named", () => {
    expect(rangeSteps).not.toHaveLength(0);
    expect(rangeSteps.map((step) => step.env?.SHA)).toEqual(
      rangeSteps.map(() => NAMED_OR_HEAD_SHA),
    );
  });

  it("keeps the triggers of a push to main, a pull request and a dispatch", () => {
    expect(workflow.on.pull_request).toBeNull();
    expect(workflow.on.push).toEqual({ branches: ["main"] });
    expect(workflow.on.workflow_dispatch).toBeNull();
  });

  it("keeps the read-only permissions", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
  });
});
