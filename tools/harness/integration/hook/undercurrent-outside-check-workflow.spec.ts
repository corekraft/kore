import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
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
const FAILURE = "Open the failure issue";
const ADDRESS = "https://undercurrent.example.test";
const LOG_TITLE = "Undercurrent outside check log";
const FAILED_TITLE = "Undercurrent outside check failed";

const curl = (output: string, exit: number): string =>
  `printf '%s' '${output}'\nexit ${exit}`;

const gh = (openTitles: string): string =>
  `echo "$*" >> "$(dirname "$0")/../gh-calls"
case "$1 $2" in
  "issue list") printf '%s\\n' "${openTitles}" ;;
  *) exit 0 ;;
esac`;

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

describe("the outside check runs once a day from a hosted runner, with no secret", () => {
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

  it("gives the job issues write only, the rest of the token none", () => {
    expect(body).toMatch(/permissions: \{\}/);
    expect(body).toMatch(/issues: write/);
  });
});

describe("the probe reports the address up only when it answers a success status", () => {
  it("reports up with the response time when the address answers 200", () => {
    const result = probe();

    expect(result.status).toBe(0);
    expect(summaryOf(result)).toMatch(/up 0\.142s HTTP 200/);
  });

  it("reports down when the probe times out, even though curl wrote no status", () => {
    const result = probe({ output: "000 10.000", exit: 28 });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down/);
    expect(summaryOf(result)).not.toMatch(/up /);
  });

  it("reports down when the address answers a server error", () => {
    const result = probe({ output: "503 0.210", exit: 0 });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down 0\.210s HTTP 503/);
  });

  it("stops with the variable name when the address is not set", () => {
    const result = probe({ address: null });

    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/UNDERCURRENT_PUBLIC_URL/);
  });
});

describe("the daily line goes to one log issue, and a failure opens one failure issue", () => {
  it("names the log issue and pins it, so one issue carries every day", () => {
    expect(body).toMatch(new RegExp(`"${LOG_TITLE}"`));
    expect(body).toMatch(/gh issue pin/);
    expect(body).toMatch(/gh issue comment/);
  });

  it("opens the failure issue when none is open", () => {
    const result = runStep(body, FAILURE, {
      env: (root) => ({
        GH_TOKEN: "test-token",
        GITHUB_OUTPUT: join(root, "output"),
        PROBE_RESULT: "down",
        FAILED_TITLE,
      }),
      stubs: { gh: gh("") },
    });

    expect(result.status).toBe(0);
    expect(readFileSync(join(result.root, "gh-calls"), "utf8")).toMatch(
      new RegExp(`issue create --title ${FAILED_TITLE}`),
    );
  });

  it("does not open a second failure issue while one is open", () => {
    const result = runStep(body, FAILURE, {
      env: (root) => ({
        GH_TOKEN: "test-token",
        GITHUB_OUTPUT: join(root, "output"),
        PROBE_RESULT: "down",
        FAILED_TITLE,
      }),
      stubs: { gh: gh(FAILED_TITLE) },
    });

    expect(result.status).toBe(0);
    expect(readFileSync(join(result.root, "gh-calls"), "utf8")).not.toMatch(
      /issue create/,
    );
  });
});
