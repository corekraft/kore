import { afterEach, describe, expect, it } from "vitest";
import {
  jobText,
  removeStepRoots,
  runStep,
  text,
} from "./app-images-workflow-support.js";

const GATE = "Refuse a caller that is not a push to the default branch";
const RESOLVE = "Resolve the platform commit from this workflow's own identity";
const LOGIN = "Log in to the registry";

afterEach(removeStepRoots);

async function runGate(event: string, ref: string, defaultBranch: string) {
  return runStep(await text(), GATE, {
    env: () => ({
      EVENT: event,
      REF: ref,
      DEFAULT_BRANCH: defaultBranch,
    }),
  });
}

function stepNames(body: string): string[] {
  return jobText(body, "base")
    .split("\n")
    .filter((line) => line.startsWith("      - name: "))
    .map((line) => line.slice("      - name: ".length));
}

describe("the gate passes only a push to the default branch", () => {
  it("passes a push to the default branch", async () => {
    const run = await runGate("push", "refs/heads/main", "main");
    expect(run.status).toBe(0);
  });

  it("refuses a push to another branch, and names the event, the ref and the fix", async () => {
    const run = await runGate("push", "refs/heads/feature", "main");
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("push");
    expect(run.stderr).toContain("refs/heads/feature");
    expect(run.stderr).toContain("push to the default branch");
  });

  it.each([
    ["workflow_dispatch", "refs/heads/main"],
    ["pull_request", "refs/pull/12/merge"],
    ["push", "refs/tags/v1.0.0"],
  ])("refuses this caller: a %s on %s", async (event, ref) => {
    const run = await runGate(event, ref, "main");
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain(event);
    expect(run.stderr).toContain(ref);
  });

  it("refuses an empty default branch", async () => {
    const run = await runGate("push", "refs/heads/main", "");
    expect(run.status).not.toBe(0);
  });
});

describe("the gate guards the base job before any step that uses the token", () => {
  it("is the first step of base, before any step that uses the token", async () => {
    const names = stepNames(await text());
    expect(names[0]).toBe(GATE);
    expect(names.indexOf(GATE)).toBeLessThan(names.indexOf(RESOLVE));
    expect(names.indexOf(GATE)).toBeLessThan(names.indexOf(LOGIN));
  });

  it("reads the three values from the step env, and its run script reads only shell variables", async () => {
    const lines = jobText(await text(), "base").split("\n");
    const start = lines.indexOf(`      - name: ${GATE}`);
    const next = lines.findIndex(
      (line, index) => index > start && line.startsWith("      - name:"),
    );
    const step = lines.slice(start, next < 0 ? lines.length : next);
    const run = step.indexOf("        run: |");
    expect(step).toContain("          EVENT: ${{ github.event_name }}");
    expect(step).toContain("          REF: ${{ github.ref }}");
    expect(step).toContain(
      "          DEFAULT_BRANCH: ${{ github.event.repository.default_branch }}",
    );
    expect(step.slice(run).join("\n")).not.toContain("${{");
  });
});
