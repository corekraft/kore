import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  callsOf,
  jobText,
  outputOf,
  permissionsOf,
  removeStepRoots,
  runStep,
  summaryOf,
  type StepRun,
} from "./app-images-workflow-support.js";
import { removeJobRoots, runJob } from "./workflow-job-support.js";

afterEach(removeStepRoots);
afterEach(removeJobRoots);

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const body = readFileSync(
  join(repo, ".github/workflows/undercurrent-outside-check.yml"),
  "utf8",
);

const FRONTEND = "Probe the frontend health";
const BFF = "Probe the BFF health";
const ADDRESS = "https://undercurrent.example.test";
const BFF_BODY = '{"status":"UP"}';

interface Reply {
  readonly body?: string;
  readonly output?: string;
  readonly exit?: number;
}

interface Replies {
  readonly frontend?: Reply;
  readonly bff?: Reply;
}

const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`;

function curlStub(replies: Replies): string {
  const frontend = {
    body: "",
    output: "200 0.142",
    exit: 0,
    ...replies.frontend,
  };
  const bff = {
    body: BFF_BODY,
    output: "200 0.142",
    exit: 0,
    ...replies.bff,
  };
  return `out=""
url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -w|--max-time) shift 2 ;;
    -sS) shift ;;
    *) url="$1"; shift ;;
  esac
done
printf '%s\\n' "$url" >> "$CURL_CALLS"
case "$url" in
  */healthz)
    body=${quote(frontend.body)}
    output=${quote(frontend.output)}
    exit_code=${frontend.exit}
    ;;
  */api/health)
    body=${quote(bff.body)}
    output=${quote(bff.output)}
    exit_code=${bff.exit}
    ;;
  *) exit 2 ;;
esac
if [ -n "$out" ] && [ "$out" != "/dev/null" ]; then
  printf '%s' "$body" > "$out"
fi
printf '%s' "$output"
exit "$exit_code"`;
}

function probe(
  step: string,
  replies: Replies = {},
  address: string | null = ADDRESS,
): StepRun {
  return runStep(body, step, {
    env: (root) => ({
      ...(address === null ? {} : { UNDERCURRENT_PUBLIC_URL: address }),
      GITHUB_OUTPUT: join(root, "output"),
      GITHUB_STEP_SUMMARY: join(root, "summary"),
      CURL_CALLS: join(root, "calls"),
    }),
    stubs: { curl: curlStub(replies) },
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

describe("the frontend probe reports the address up only when /healthz answers a success status", () => {
  it("calls /healthz on the public address", () => {
    const result = probe(FRONTEND);

    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([`${ADDRESS}/healthz`]);
  });

  it("reports the frontend up with the response time when /healthz answers 200", () => {
    const result = probe(FRONTEND);

    expect(result.status).toBe(0);
    expect(summaryOf(result)).toMatch(/up 0\.142s HTTP 200/);
    expect(outputOf(result)).toMatch(/^result=up$/m);
    expect(outputOf(result)).toMatch(/^line=.* up 0\.142s HTTP 200$/m);
  });

  it("reports the frontend down when /healthz times out, even though curl wrote no status", () => {
    const result = probe(FRONTEND, {
      frontend: { output: "000 10.000", exit: 28 },
    });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down/);
    expect(summaryOf(result)).not.toMatch(/up /);
    expect(outputOf(result)).toMatch(/^result=down$/m);
    expect(outputOf(result)).toMatch(/^line=.* down /m);
    expect(result.stdout + result.stderr).toMatch(/Restore the public address/);
  });

  it("reports the frontend down when /healthz answers a 2xx status but curl exits non-zero", () => {
    const result = probe(FRONTEND, {
      frontend: { output: "200 10.000", exit: 28 },
    });

    expect(result.status).toBe(1);
    expect(outputOf(result)).toMatch(/^result=down$/m);
  });

  it("reports the frontend down when /healthz answers a server error", () => {
    const result = probe(FRONTEND, {
      frontend: { output: "503 0.210", exit: 0 },
    });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down 0\.210s HTTP 503/);
    expect(result.stdout + result.stderr).toMatch(/Restore the public address/);
  });

  it("stops with the variable name when the address is not set", () => {
    const result = probe(FRONTEND, {}, null);

    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/UNDERCURRENT_PUBLIC_URL/);
  });
});

describe("the BFF probe reports the BFF up only when /api/health answers 200 with status UP and no other detail", () => {
  it("calls /api/health on the public address", () => {
    const result = probe(BFF);

    expect(result.status).toBe(0);
    expect(callsOf(result)).toEqual([`${ADDRESS}/api/health`]);
  });

  it("reports the BFF up with the response time when /api/health answers 200 with status UP", () => {
    const result = probe(BFF);

    expect(result.status).toBe(0);
    expect(summaryOf(result)).toMatch(/up 0\.142s HTTP 200/);
    expect(outputOf(result)).toMatch(/^result=up$/m);
    expect(outputOf(result)).toMatch(/^line=.* up 0\.142s HTTP 200$/m);
  });

  it("reports the BFF down when /api/health times out, even though curl wrote no status", () => {
    const result = probe(BFF, {
      bff: { body: "", output: "000 10.000", exit: 28 },
    });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down/);
    expect(summaryOf(result)).not.toMatch(/up /);
    expect(outputOf(result)).toMatch(/^result=down$/m);
    expect(outputOf(result)).toMatch(/^line=.* down /m);
    expect(result.stdout + result.stderr).toMatch(/\/api\/health/);
  });

  it("reports the BFF down when /api/health answers a 2xx status but curl exits non-zero", () => {
    const result = probe(BFF, {
      bff: { output: "200 10.000", exit: 28 },
    });

    expect(result.status).toBe(1);
    expect(outputOf(result)).toMatch(/^result=down$/m);
  });

  it("reports the BFF down when /api/health answers a server error", () => {
    const result = probe(BFF, {
      bff: { body: "<html>bad gateway</html>", output: "503 0.210", exit: 0 },
    });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down 0\.210s HTTP 503/);
    expect(result.stdout + result.stderr).toMatch(/\/api\/health/);
  });

  it("reports the BFF down when /api/health answers 200 with a body that is not the BFF health body", () => {
    const result = probe(BFF, {
      bff: {
        body: "<!doctype html><html></html>",
        output: "200 0.142",
        exit: 0,
      },
    });

    expect(result.status).toBe(1);
    expect(outputOf(result)).toMatch(/^result=down$/m);
    expect(result.stdout + result.stderr).toMatch(/\/api\/health/);
  });

  it("reports the BFF down when /api/health answers 200 with internal detail in the body", () => {
    const result = probe(BFF, {
      bff: {
        body: '{"status":"UP","database":"down"}',
        output: "200 0.142",
        exit: 0,
      },
    });

    expect(result.status).toBe(1);
    expect(outputOf(result)).toMatch(/^result=down$/m);
  });

  it("stops with the variable name when the address is not set", () => {
    const result = probe(BFF, {}, null);

    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/UNDERCURRENT_PUBLIC_URL/);
  });
});

describe("the BFF probe names the health route flag when /api/health answers 404", () => {
  it("names undercurrent.bff-health-route in the failure text", () => {
    const result = probe(BFF, {
      bff: { body: "", output: "404 0.142", exit: 0 },
    });

    expect(result.status).toBe(1);
    expect(summaryOf(result)).toMatch(/down 0\.142s HTTP 404/);
    expect(outputOf(result)).toMatch(/^result=down$/m);
    const lines = (result.stdout + result.stderr).trim().split("\n");
    expect(lines.slice(1)).toEqual([
      `The BFF health path ${ADDRESS}/api/health answered HTTP 404. undercurrent.bff-health-route can be off in the environment at UNDERCURRENT_PUBLIC_URL; activating the flag fixes this. Then run the undercurrent-outside-check workflow again with workflow_dispatch.`,
    ]);
  });
});

describe("the check fails when either the frontend or the BFF is down", () => {
  it("reports both healths up when the frontend and the BFF answer 200", () => {
    const frontend = probe(FRONTEND);
    const bff = probe(BFF);

    expect(frontend.status).toBe(0);
    expect(summaryOf(frontend)).toMatch(/up 0\.142s HTTP 200/);
    expect(bff.status).toBe(0);
    expect(summaryOf(bff)).toMatch(/up 0\.142s HTTP 200/);
  });

  it("fails the BFF while the frontend still answers when only the BFF is down", () => {
    const frontend = probe(FRONTEND);
    const bff = probe(BFF, {
      bff: { body: "<html>bad gateway</html>", output: "503 0.210", exit: 0 },
    });

    expect(frontend.status).toBe(0);
    expect(summaryOf(frontend)).toMatch(/up 0\.142s HTTP 200/);
    expect(bff.status).toBe(1);
    expect(outputOf(bff)).toMatch(/^result=down$/m);
  });

  it("fails the frontend when the frontend is down", () => {
    const frontend = probe(FRONTEND, {
      frontend: { output: "503 0.210", exit: 0 },
    });

    expect(frontend.status).toBe(1);
    expect(outputOf(frontend)).toMatch(/^result=down$/m);
  });

  it("writes one line for the frontend down and one for the BFF up when the frontend probe fails", () => {
    const flag = Buffer.from(
      JSON.stringify({ flags: { "undercurrent.outside-check": true } }),
    ).toString("base64");
    const result = runJob(body, "outside", {
      env: (root, step) => ({
        GH_TOKEN: "test-token",
        GH_REPO: "corekraft/kore",
        UNDERCURRENT_PUBLIC_URL: ADDRESS,
        GITHUB_OUTPUT: join(root, `output-${step.id ?? step.name}`),
        GITHUB_STEP_SUMMARY: join(root, "summary"),
        CURL_CALLS: join(root, "calls"),
      }),
      stubs: {
        gh: `printf '%s' '${flag}'`,
        curl: curlStub({ frontend: { output: "503 0.210", exit: 0 } }),
      },
    });
    expect(result.status).toBe(1);
    const lines = readFileSync(join(result.root, "summary"), "utf8")
      .trim()
      .split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/ down 0\.210s HTTP 503$/);
    expect(lines[1]).toMatch(/ up 0\.142s HTTP 200$/);
  });
});
