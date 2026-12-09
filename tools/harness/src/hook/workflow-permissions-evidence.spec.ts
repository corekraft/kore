import { describe, expect, it } from "vitest";
import { evidenceJobProblems } from "./workflow-permissions-evidence.js";

const MAIN_GATE = "github.ref == 'refs/heads/main'";
const SCOPES = {
  contents: "read",
  "pull-requests": "write",
  statuses: "write",
};
const ONLY_DISPATCH = ["workflow_dispatch"];

const job = (over: Record<string, unknown> = {}) => ({
  if: MAIN_GATE,
  environment: "evidence",
  "runs-on": "ubuntu-latest",
  permissions: SCOPES,
  ...over,
});

const problems = (
  over: Record<string, unknown> = {},
  on: string[] | null = ONLY_DISPATCH,
) => evidenceJobProblems("evidence.yml", "evidence", job(over), on);

describe("evidenceJobProblems: which job the guard admits", () => {
  it("finds nothing wrong with the job that holds exactly its three scopes on a main workflow_dispatch run", () => {
    expect(problems()).toEqual([]);
  });

  it("leaves another job name to the ordinary write refusal", () => {
    expect(
      evidenceJobProblems("evidence.yml", "build", job(), ONLY_DISPATCH),
    ).toBeUndefined();
  });

  it("leaves the same job name in another workflow file to the ordinary write refusal", () => {
    expect(
      evidenceJobProblems("check.yml", "evidence", job(), ONLY_DISPATCH),
    ).toBeUndefined();
  });

  it("leaves a job that is not a mapping to the ordinary refusal", () => {
    expect(
      evidenceJobProblems("evidence.yml", "evidence", "steps", ONLY_DISPATCH),
    ).toBeUndefined();
  });
});

describe("evidenceJobProblems: the exact scopes of the job", () => {
  it("refuses an extra write scope, naming what the job asked for", () => {
    expect(problems({ permissions: { ...SCOPES, issues: "write" } })).toEqual([
      "evidence.yml: job evidence requests contents: read, pull-requests: write, statuses: write, issues: write; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
    ]);
  });

  it("refuses a missing scope", () => {
    expect(
      problems({ permissions: { contents: "read", statuses: "write" } }),
    ).toEqual([
      "evidence.yml: job evidence requests contents: read, statuses: write; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
    ]);
  });

  it("refuses a scope at the wrong level", () => {
    expect(problems({ permissions: { ...SCOPES, contents: "write" } })).toEqual(
      [
        "evidence.yml: job evidence requests contents: write, pull-requests: write, statuses: write; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
      ],
    );
  });

  it("refuses write-all, naming it", () => {
    expect(problems({ permissions: "write-all" })).toEqual([
      "evidence.yml: job evidence requests write-all; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
    ]);
  });

  it("refuses a job with no permissions", () => {
    expect(problems({ permissions: undefined })).toEqual([
      "evidence.yml: job evidence requests no scope; it must request exactly contents: read, pull-requests: write, statuses: write, so drop the rest",
    ]);
  });
});

describe("evidenceJobProblems: the gate and the trigger of the job", () => {
  const gateFix = `evidence.yml: job evidence must run only on a main run, so a branch cannot change the workflow it runs; add \`if: ${MAIN_GATE}\``;

  it("refuses a job with no main gate", () => {
    expect(problems({ if: undefined })).toEqual([gateFix]);
  });

  it("refuses a gate that ORs in another ref", () => {
    expect(
      problems({ if: `${MAIN_GATE} || github.ref_type == 'tag'` }),
    ).toEqual([gateFix]);
  });

  const environmentFix =
    "evidence.yml: job evidence must name the GitHub environment evidence, whose deployment branches are limited to main, so GitHub enforces main-only and not only the if line; add `environment: evidence`";

  it("refuses a job with no environment", () => {
    expect(problems({ environment: undefined })).toEqual([environmentFix]);
  });

  it("refuses a job in another environment", () => {
    expect(problems({ environment: "production" })).toEqual([environmentFix]);
  });

  it("refuses an environment written as a mapping, which the guard does not read whole", () => {
    expect(problems({ environment: { name: "evidence" } })).toEqual([
      environmentFix,
    ]);
  });

  it("refuses a pull_request trigger beside workflow_dispatch", () => {
    expect(problems({}, ["workflow_dispatch", "pull_request"])).toEqual([
      "evidence.yml: job evidence may write only when workflow_dispatch is the sole trigger, but evidence.yml runs on workflow_dispatch, pull_request; keep only `on: workflow_dispatch`",
    ]);
  });

  it("refuses a workflow with no trigger", () => {
    expect(problems({}, [])).toEqual([
      "evidence.yml: job evidence may write only when workflow_dispatch is the sole trigger, but evidence.yml runs on no trigger; keep only `on: workflow_dispatch`",
    ]);
  });

  it("skips the trigger check when the trigger could not be read", () => {
    expect(problems({}, null)).toEqual([]);
  });
});
