import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");

type Job = { steps?: { name?: string }[] };

const checkJobs = (): Record<string, Job> =>
  JSON.parse(
    execFileSync(
      "yq",
      ["-o=json", ".", join(repo, ".github/workflows/check.yml")],
      { encoding: "utf8" },
    ),
  ).jobs;

describe("the fixed job of the check workflow", () => {
  it("check.yml has no job named fast, and its changes job runs the fast checks", () => {
    const jobs = checkJobs();
    expect(Object.keys(jobs)).not.toContain("fast");
    const names = (jobs.changes?.steps ?? []).map((step) => step.name);
    expect(names).toContain("Typecheck, lint and related unit tests");
    expect(names).toContain("Audit code comments");
  });
});
