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
const REPO = "corekraft/kore";
const LOG_TITLE = "Undercurrent outside check log";
const FAILED_TITLE = "Undercurrent outside check failed";
const LINE = "2026-12-23T06:17Z up 0.142s HTTP 200";
const RUN_URL = "https://github.com/corekraft/kore/actions/runs/42";

const curl = (output: string, exit: number): string =>
  `printf '%s' '${output}'\nexit ${exit}`;

const gh = (openTitles: string, listExit = 0): string =>
  `echo "$*" >> "$(dirname "$0")/../gh-calls"
case "$1 $2" in
  "api "*) printf '%s\\n' "${openTitles}"; exit ${listExit} ;;
  *) exit 0 ;;
esac`;

interface LogGh {
  readonly list?: string;
  readonly listExit?: number;
  readonly pinned?: string;
  readonly pinExit?: number;
  readonly pinError?: string;
  readonly comments?: string;
}

const logGh = ({
  list = "",
  listExit = 0,
  pinned = "false",
  pinExit = 0,
  pinError = "",
  comments = "[]",
}: LogGh): string =>
  `echo "$*" >> "$(dirname "$0")/../gh-calls"
case "$1 $2" in
  "issue create") echo 'https://github.com/corekraft/kore/issues/99' ;;
  "issue view") echo '${pinned}' ;;
  "issue pin") echo '${pinError}' >&2; exit ${pinExit} ;;
  "api "*) case "$*" in *PATCH*) exit 0 ;; *labels=*) printf '%s' '${list}'; exit ${listExit} ;; *comments*) printf '%s' '${comments}' | jq -r "\${@: -1}" ;; *) exit 0 ;; esac ;;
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
    env: () => ({ GH_TOKEN: "test-token", GH_REPO: REPO, LINE, LOG_TITLE }),
    stubs: { gh: logGh(stub) },
  });
}

function failureStep(openTitles: string, listExit = 0): StepRun {
  return runStep(body, FAILURE, {
    env: (root) => ({
      GH_TOKEN: "test-token",
      GH_REPO: REPO,
      GITHUB_OUTPUT: join(root, "output"),
      PROBE_RESULT: "down",
      FAILED_TITLE,
      LINE,
      RUN_URL,
    }),
    stubs: { gh: gh(openTitles, listExit) },
  });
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

  it("gives the job contents read and issues write, the rest of the token none", () => {
    expect(body).toMatch(/^permissions: \{\}$/m);
    expect(permissionsOf(jobText(body, "outside"))).toEqual([
      "contents: read",
      "issues: write",
    ]);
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
  });

  it("stops with the variable name when the address is not set", () => {
    const result = probe({ address: null });

    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/UNDERCURRENT_PUBLIC_URL/);
  });
});

describe("the daily line is one line a day, and its log issue is found by label", () => {
  it("finds the log issue through the REST label read, never by a search index that can lag", () => {
    const result = logStep({ list: "12" });

    expect(ghCallsOf(result)).toMatch(
      /api --paginate repos\/corekraft\/kore\/issues\?labels=undercurrent-outside-check-log/,
    );
    expect(ghCallsOf(result)).not.toMatch(/issue list|--search/);
  });

  it("edits the day's line when a run already wrote one, and writes no second line", () => {
    const comments = '[{"id":77,"body":"2026-12-23T06:17Z up"}]';
    const result = logStep({ list: "12", comments });

    expect(ghCallsOf(result)).toMatch(
      /api -X PATCH repos\/corekraft\/kore\/issues\/comments\/77/,
    );
    expect(ghCallsOf(result)).not.toMatch(/issue comment/);
  });

  it("writes a new line when only an earlier day's line exists, and edits no earlier comment", () => {
    const comments = '[{"id":66,"body":"2026-12-22T06:17Z up"}]';
    const result = logStep({ list: "12", comments });

    expect(result.status).toBe(0);
    expect(ghCallsOf(result)).toMatch(
      /issue comment 12 --body 2026-12-23T06:17Z up/,
    );
    expect(ghCallsOf(result)).not.toMatch(/-X PATCH/);
  });

  it("creates the log label and the log issue when none is open, then writes the line, then pins it", () => {
    const result = logStep({ list: "" });
    const calls = ghCallsOf(result).trim().split("\n");
    const label = calls.findIndex((line) =>
      line.startsWith("label create undercurrent-outside-check-log"),
    );
    const create = calls.findIndex((line) =>
      line.startsWith(`issue create --title ${LOG_TITLE}`),
    );
    const comment = calls.findIndex((line) =>
      line.startsWith("issue comment 99 "),
    );
    const pin = calls.findIndex((line) => line === "issue pin 99");

    expect(result.status).toBe(0);
    expect(label).toBeGreaterThan(-1);
    expect(create).toBeGreaterThan(label);
    expect(comment).toBeGreaterThan(create);
    expect(pin).toBeGreaterThan(comment);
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

  it("pins an open log issue that is not pinned yet", () => {
    const result = logStep({ list: "12", pinned: "false" });

    expect(ghCallsOf(result)).toMatch(/issue pin 12/);
  });

  it("leaves an open log issue alone when it is already pinned", () => {
    const result = logStep({ list: "12", pinned: "true" });

    expect(ghCallsOf(result)).not.toMatch(/issue pin/);
  });

  it("keeps the day's line and names the fix when the pin limit is reached", () => {
    const result = logStep({
      list: "12",
      pinned: "false",
      pinExit: 1,
      pinError: "maximum of 3 pinned issues reached",
    });

    expect(result.status).toBe(0);
    expect(ghCallsOf(result)).toMatch(/issue comment 12/);
    expect(result.stdout + result.stderr).toMatch(/unpin/);
  });

  it("keeps the day's line, then fails the job with gh's error when the pin fails for another reason", () => {
    const result = logStep({
      list: "12",
      pinned: "false",
      pinExit: 1,
      pinError: "HTTP 403: Resource not accessible",
    });

    expect(result.status).not.toBe(0);
    expect(ghCallsOf(result)).toMatch(/issue comment 12/);
    expect(result.stdout + result.stderr).toMatch(/Resource not accessible/);
  });

  it("fails the job, with gh's error, when the API rate limit stops the pin", () => {
    const result = logStep({
      list: "12",
      pinned: "false",
      pinExit: 1,
      pinError: "API rate limit exceeded for user",
    });

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(/rate limit exceeded/);
    expect(result.stdout + result.stderr).not.toMatch(/unpin/);
  });

  it("writes nothing when the log issues cannot be listed", () => {
    const result = logStep({ list: "", listExit: 1 });

    expect(result.status).not.toBe(0);
    expect(ghCallsOf(result)).not.toMatch(/issue (create|comment|pin)/);
  });
});

describe("a failure opens one failure issue that names the probe and the run", () => {
  it("opens the failure issue when none is open, under its label", () => {
    const result = failureStep("");

    expect(result.status).toBe(0);
    expect(ghCallsOf(result)).toMatch(
      new RegExp(`issue create --title ${FAILED_TITLE}`),
    );
    expect(ghCallsOf(result)).toMatch(
      /api --paginate repos\/corekraft\/kore\/issues\?labels=undercurrent-outside-check-failure/,
    );
    expect(ghCallsOf(result)).not.toMatch(/issue list|--search/);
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
