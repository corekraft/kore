import { describe, expect, it } from "vitest";
import { readonly } from "./workflow-permissions-support.js";
import { permissionProblems } from "./workflow-permissions.js";

describe("permissionProblems: the jobs map", () => {
  const base = readonly("ci.yml")["ci.yml"] ?? "";
  const withJobs = (jobs: string) => base.replace(/jobs:\n[\s\S]*$/, jobs);
  const REFUSAL =
    "ci.yml: jobs is not a map of job names, so the guard cannot check any job; write jobs: with one key for each job";

  it.each([
    ["missing", ""],
    ["null", "jobs: null\n"],
    ["a list", "jobs:\n  - build\n"],
    ["text", "jobs: build\n"],
    ["an empty map", "jobs: {}\n"],
  ])("refuses jobs as %s and runs no other job check", (_form, jobs) => {
    expect(permissionProblems({ "ci.yml": withJobs(jobs) })).toEqual([REFUSAL]);
  });

  it("accepts a jobs map that names each job", () => {
    expect(permissionProblems({ "ci.yml": base })).toEqual([]);
  });
});
