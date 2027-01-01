import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeJobRoots, runJob } from "./workflow-job-support.js";

afterEach(removeJobRoots);

const body = [
  "name: sample",
  "",
  "on: workflow_dispatch",
  "",
  "jobs:",
  "  sample:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - name: Write the first result",
  "        id: first",
  "        run: |",
  "          echo note",
  "      - name: Run after the first result",
  "        if: steps.first.outputs.value == 'true'",
  "        run: |",
  "          echo ran",
  "",
].join("\n");

describe("a job run reads each step output", () => {
  it("reads no outputs when the step wrote no output file", () => {
    const result = runJob(body, "sample", {
      env: (root) => ({ GITHUB_OUTPUT: join(root, "missing") }),
    });

    expect(result.status).toBe(0);
    expect(
      result.steps.find((step) => step.name === "Run after the first result")
        ?.ran,
    ).toBe(false);
  });

  it("rethrows the error when the output path cannot be read for a reason other than ENOENT", () => {
    let thrown: unknown;
    try {
      runJob(body, "sample", {
        env: (root) => ({ GITHUB_OUTPUT: join(root, "output") }),
        setup: (root) => mkdirSync(join(root, "output")),
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).toMatchObject({ code: "EISDIR" });
  });
});
