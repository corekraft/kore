import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const CHECK_WORKFLOW = new URL(
  "../../../../.github/workflows/check.yml",
  import.meta.url,
);
const NAMED_OR_EVENT_SHA = "${{ inputs.sha || github.sha }}";
const NAMED_IS_ON_MAIN_IF =
  "github.event_name == 'workflow_dispatch' && inputs.sha != ''";

type Step = {
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
};
type Job = {
  name?: string;
  needs?: string | string[];
  steps?: Step[];
};
type Workflow = {
  on: Record<string, unknown>;
  permissions: unknown;
  jobs: Record<string, Job>;
};

const workflow = parse(readFileSync(CHECK_WORKFLOW, "utf8")) as Workflow;
const jobs = Object.entries(workflow.jobs);
const steps = jobs.flatMap(([, job]) => job.steps ?? []);
const checkouts = steps.filter((step) =>
  step.uses?.startsWith("actions/checkout@"),
);
const rangeSteps = steps.filter(
  (step) => step.name === "Resolve the range of the change",
);
const jobsThatStartFirst = jobs.filter(([, job]) => job.needs === undefined);

function expectEveryJobNamedForTheCommit(): void {
  for (const [key, job] of jobs) {
    expect(job.name, `job ${key}`).toBe(
      `\${{ inputs.sha && format('${key} {0}', inputs.sha) || '${key}' }}`,
    );
  }
}

function expectRefusalInEachStartingJob(): void {
  expect(jobsThatStartFirst.map(([name]) => name)).toEqual(
    expect.arrayContaining(["scan", "changes", "knowledge-base"]),
  );
  for (const [name, job] of jobsThatStartFirst) {
    const refusal = (job.steps ?? []).filter(
      (step) => step.if === NAMED_IS_ON_MAIN_IF,
    );
    expect(refusal, `job ${name}`).toHaveLength(1);
    const refusalStep = refusal[0];
    expect(refusalStep?.run, `job ${name}`).toContain(
      'git merge-base --is-ancestor "$SHA" origin/main',
    );
    expect(refusalStep?.env, `job ${name}`).toEqual({
      REF_NAME: "${{ github.ref_name }}",
      SHA: "${{ inputs.sha }}",
    });
  }
}

describe("check.yml runs the check set on one commit that a dispatch names", () => {
  it("takes an optional full-commit sha input on a dispatch, and no workflow_call", () => {
    expect(workflow.on.workflow_dispatch).toEqual({
      inputs: {
        sha: {
          description: expect.any(String),
          required: false,
          default: "",
          type: "string",
        },
      },
    });
    expect(workflow.on.workflow_call).toBeUndefined();
  });

  it("keeps the pull request and push triggers as they were", () => {
    expect(workflow.on.pull_request).toBeNull();
    expect(workflow.on.push).toEqual({ branches: ["main"] });
  });

  it("checks out the named commit, or the commit of the event when none is named, in every checkout", () => {
    expect(checkouts).not.toHaveLength(0);
    expect(checkouts.map((step) => step.with?.ref)).toEqual(
      checkouts.map(() => NAMED_OR_EVENT_SHA),
    );
  });

  it("ranges the change from the named commit, or the commit of the event, in every range step", () => {
    expect(rangeSteps).not.toHaveLength(0);
    expect(rangeSteps.map((step) => step.env?.SHA)).toEqual(
      rangeSteps.map(() => NAMED_OR_EVENT_SHA),
    );
  });

  it("names every job for the named commit, so no run posts a plain job name on the head of main", () => {
    expectEveryJobNamedForTheCommit();
  });

  it("puts the named-commit refusal in each job that starts without needs", () => {
    expectRefusalInEachStartingJob();
  });

  it("runs that refusal after a checkout with full history, so origin/main exists", () => {
    for (const [name, job] of jobsThatStartFirst) {
      const jobSteps = job.steps ?? [];
      const refusalIndex = jobSteps.findIndex(
        (step) => step.if === NAMED_IS_ON_MAIN_IF,
      );
      const checkoutIndex = jobSteps.findIndex((step) =>
        step.uses?.startsWith("actions/checkout@"),
      );
      const checkout = jobSteps[checkoutIndex];
      expect(checkoutIndex, `job ${name}`).toBeGreaterThanOrEqual(0);
      expect(refusalIndex, `job ${name}`).toBeGreaterThan(checkoutIndex);
      expect(checkout?.with?.["fetch-depth"], `job ${name}`).toBe(0);
    }
  });

  it("grants only read permissions", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
  });
});
