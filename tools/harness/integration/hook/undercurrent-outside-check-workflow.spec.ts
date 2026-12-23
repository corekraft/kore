import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  jobText,
  permissionsOf,
  removeStepRoots,
  runStep,
  type StepRun,
} from "./app-images-workflow-support.js";

afterEach(removeStepRoots);

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const body = readFileSync(
  join(repo, ".github/workflows/undercurrent-outside-check.yml"),
  "utf8",
);

const PROBE = "Probe the public address";
const ADDRESS = "https://undercurrent.example.test";

const curl = (output: string, exit: number): string =>
  `printf '%s' '${output}'\nexit ${exit}`;

interface ProbeCase {
  readonly output?: string;
  readonly exit?: number;
  readonly address?: string | null;
}

function probe({
  output = "200 0.142",
  exit = 0,
  address = ADDRESS,
}: ProbeCase = {}): StepRun {
  return runStep(body, PROBE, {
    env: (root) => ({
      ...(address === null ? {} : { UNDERCURRENT_PUBLIC_URL: address }),
      GITHUB_OUTPUT: join(root, "output"),
      GITHUB_STEP_SUMMARY: join(root, "summary"),
    }),
    stubs: { curl: curl(output, exit) },
  });
}

function summaryOf(result: StepRun): string {
  return readFileSync(join(result.root, "summary"), "utf8");
}

function outputOf(result: StepRun): string {
  return readFileSync(join(result.root, "output"), "utf8");
}

describe("the Undercurrent outside check runs once a day from a hosted runner, with no secret", () => {
  it("runs on a daily schedule and on workflow_dispatch", () => {
    expect(body).toMatch(/^on:\n/m);
    expect(body).toMatch(/schedule:\n {4}- cron: "\d+ \d+ \* \* \*"/);
    expect(body).toMatch(/workflow_dispatch:/);
    expect(body).toMatch(/runs-on: ubuntu-latest/);
  });

  it("holds no secret, and reads the address from the repository variable", () => {
    expect(body).not.toMatch(/secrets\./);
    expect(body).toMatch(
      /UNDERCURRENT_PUBLIC_URL: \$\{\{ vars\.UNDERCURRENT_PUBLIC_URL \}\}/,
    );
  });

  it("gives the job contents read only, the rest of the token none", () => {
    expect(body).toMatch(/^permissions: \{\}$/m);
    expect(permissionsOf(jobText(body, "outside"))).toEqual(["contents: read"]);
  });

  it("points gh at this repository, since the job checks no code out", () => {
    expect(body).toMatch(/GH_REPO: \$\{\{ github\.repository \}\}/);
  });

  it("serializes the runs, so a manual run never races the daily one", () => {
    expect(body).toMatch(
      /concurrency:\n {2}group: undercurrent-outside-check\n {2}cancel-in-progress: false/,
    );
  });
});

describe("the probe reports the address up only when it answers a success status", () => {
  it("reports up with the response time when the address answers 200", () => {
    const result = probe();

    expect(result.status).toBe(0);
    expect(summaryOf(result)).toMatch(/up 0\.142s HTTP 200/);
    expect(outputOf(result)).toMatch(/^result=up$/m);
    expect(outputOf(result)).toMatch(/^line=.* up 0\.142s HTTP 200$/m);
  });

  it("reports down when the probe times out, even though curl wrote no status", () => {
    const result = probe({ output: "000 10.000", exit: 28 });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down/);
    expect(summaryOf(result)).not.toMatch(/up /);
    expect(outputOf(result)).toMatch(/^result=down$/m);
    expect(outputOf(result)).toMatch(/^line=.* down /m);
    expect(result.stdout + result.stderr).toMatch(/Restore the public address/);
  });

  it("reports down when the address answers a 2xx status but curl exits non-zero", () => {
    const result = probe({ output: "200 10.000", exit: 28 });

    expect(result.status).toBe(1);
    expect(outputOf(result)).toMatch(/^result=down$/m);
  });

  it("reports down when the address answers a server error", () => {
    const result = probe({ output: "503 0.210", exit: 0 });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down 0\.210s HTTP 503/);
    expect(result.stdout + result.stderr).toMatch(/Restore the public address/);
  });

  it("stops with the variable name when the address is not set", () => {
    const result = probe({ address: null });

    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/UNDERCURRENT_PUBLIC_URL/);
  });
});
