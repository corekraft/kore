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
const LOG = "Write the daily line to the log issue";
const FAILURE = "Open the failure issue";
const ADDRESS = "https://undercurrent.example.test";
const LOG_TITLE = "Undercurrent outside check log";
const FAILED_TITLE = "Undercurrent outside check failed";
const LINE = "2026-12-23T06:17Z up 0.142s HTTP 200";
const RUN_URL = "https://github.com/corekraft/kore/actions/runs/42";

const curl = (output: string, exit: number): string =>
  `printf '%s' '${output}'\nexit ${exit}`;

const gh = (openTitles: string, listExit = 0): string =>
  `echo "$*" >> "$(dirname "$0")/../gh-calls"
case "$1 $2" in
  "issue list") printf '%s\\n' "${openTitles}"; exit ${listExit} ;;
  *) exit 0 ;;
esac`;

interface LogGh {
  readonly list?: string;
  readonly listExit?: number;
  readonly pinned?: string;
  readonly pinExit?: number;
}

const logGh = ({
  list = "",
  listExit = 0,
  pinned = "false",
  pinExit = 0,
}: LogGh): string =>
  `echo "$*" >> "$(dirname "$0")/../gh-calls"
case "$1 $2" in
  "issue list") printf '%s' '${list}'; exit ${listExit} ;;
  "issue create") echo 'https://github.com/corekraft/kore/issues/99' ;;
  "issue view") echo '${pinned}' ;;
  "issue pin") exit ${pinExit} ;;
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

function outputOf(result: StepRun): string {
  return readFileSync(join(result.root, "output"), "utf8");
}

function ghCallsOf(result: StepRun): string {
  return readFileSync(join(result.root, "gh-calls"), "utf8");
}

function logStep(stub: LogGh): StepRun {
  return runStep(body, LOG, {
    env: () => ({ GH_TOKEN: "test-token", LINE, LOG_TITLE }),
    stubs: { gh: logGh(stub) },
  });
}

function failureStep(openTitles: string, listExit = 0): StepRun {
  return runStep(body, FAILURE, {
    env: (root) => ({
      GH_TOKEN: "test-token",
      GITHUB_OUTPUT: join(root, "output"),
      PROBE_RESULT: "down",
      FAILED_TITLE,
      LINE,
      RUN_URL,
    }),
    stubs: { gh: gh(openTitles, listExit) },
  });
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
    expect(body).toMatch(/^permissions: \{\}$/m);
    expect(permissionsOf(jobText(body, "outside"))).toEqual(["issues: write"]);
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

describe("the log and failure steps run on the probe's result", () => {
  it("writes the daily line whenever the probe produced one, down days included", () => {
    expect(body).toMatch(/if: always\(\) && steps\.probe\.outputs\.line != ''/);
  });

  it("opens the failure issue only on a down result", () => {
    expect(body).toMatch(
      /if: always\(\) && steps\.probe\.outputs\.result == 'down'/,
    );
  });
});

describe("the daily line goes to one pinned log issue", () => {
  it("appends the daily line to the open log issue and creates no second one", () => {
    const result = logStep({ list: "12" });

    expect(result.status).toBe(0);
    expect(ghCallsOf(result)).toMatch(
      /issue comment 12 --body 2026-12-23T06:17Z up/,
    );
    expect(ghCallsOf(result)).not.toMatch(/issue create/);
  });

  it("creates the log issue when none is open, then writes the line to it, then pins it", () => {
    const result = logStep({ list: "" });
    const calls = ghCallsOf(result).trim().split("\n");
    const comment = calls.findIndex((line) =>
      line.startsWith("issue comment 99 "),
    );
    const pin = calls.findIndex((line) => line === "issue pin 99");

    expect(result.status).toBe(0);
    expect(
      calls.some((line) =>
        line.startsWith(`issue create --title ${LOG_TITLE}`),
      ),
    ).toBe(true);
    expect(comment).toBeGreaterThan(-1);
    expect(pin).toBeGreaterThan(comment);
  });

  it("pins an open log issue that is not pinned yet", () => {
    const result = logStep({ list: "12", pinned: "false" });

    expect(ghCallsOf(result)).toMatch(/issue pin 12/);
  });

  it("leaves an open log issue alone when it is already pinned", () => {
    const result = logStep({ list: "12", pinned: "true" });

    expect(ghCallsOf(result)).not.toMatch(/issue pin/);
  });

  it("keeps the day's line and names the fix when the pin is refused", () => {
    const result = logStep({ list: "12", pinned: "false", pinExit: 1 });

    expect(result.status).toBe(0);
    expect(ghCallsOf(result)).toMatch(/issue comment 12/);
    expect(result.stdout + result.stderr).toMatch(/unpin/);
  });

  it("writes nothing when the log issues cannot be listed", () => {
    const result = logStep({ list: "", listExit: 1 });

    expect(result.status).not.toBe(0);
    expect(ghCallsOf(result)).not.toMatch(/issue (create|comment|pin)/);
  });
});

describe("a failure opens one failure issue that names the probe and the run", () => {
  it("opens the failure issue when none is open", () => {
    const result = failureStep("");

    expect(result.status).toBe(0);
    expect(ghCallsOf(result)).toMatch(
      new RegExp(`issue create --title ${FAILED_TITLE}`),
    );
  });

  it("names the probe line and the run in the failure issue, so the next reader can act", () => {
    const result = failureStep("");

    expect(ghCallsOf(result)).toContain(LINE);
    expect(ghCallsOf(result)).toContain(RUN_URL);
    expect(ghCallsOf(result)).toContain("Restore the public address");
    expect(ghCallsOf(result)).toContain("workflow_dispatch");
  });

  it("does not open a second failure issue while one is open", () => {
    const result = failureStep(FAILED_TITLE);

    expect(result.status).toBe(0);
    expect(ghCallsOf(result)).not.toMatch(/issue create/);
  });

  it("opens no failure issue when the open issues cannot be listed", () => {
    const result = failureStep("", 1);

    expect(result.status).not.toBe(0);
    expect(ghCallsOf(result)).not.toMatch(/issue create/);
  });
});
