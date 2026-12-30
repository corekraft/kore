import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const SCRIPT = ".github/scripts/wait-release-gate.sh";
const SHA = "1".repeat(40);
const OTHER = "2".repeat(40);
const OWN_REPO = { full_name: "corekraft/kore" };
const FORK_REPO = { full_name: "someone/kore" };
const INT = 101;
const CHECK = 202;

const FAKE_GH = `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$FAKE_LOG"
url="$2"
jq -c --arg url "$url" '
  if ($url | test("/actions/workflows/integration.yml/runs")) then .integrationRuns
  elif ($url | test("/actions/workflows/check.yml/runs")) then .checkRuns
  else ($url | capture("/actions/runs/(?<id>[0-9]+)/jobs").id) as $id
    | (.jobs[$id] // {"total_count": 0, "jobs": []})
  end
' "$FAKE_DATA"
`;

function run(
  id: number,
  options: { head?: string; repository?: { full_name: string } } = {},
) {
  return {
    id,
    head_sha: options.head ?? SHA,
    head_repository: options.repository ?? OWN_REPO,
    status: "completed",
    conclusion: "success",
  };
}

function runList(...runs: ReturnType<typeof run>[]) {
  return { total_count: runs.length, workflow_runs: runs };
}

function job(
  name: string,
  status = "completed",
  conclusion: string | null = "success",
) {
  return { name, status, conclusion };
}

function jobs(...list: ReturnType<typeof job>[]) {
  return { total_count: list.length, jobs: list };
}

function fixture({
  integrationRuns = runList(run(INT)),
  checkRuns = runList(run(CHECK)),
  integrationJobs = [
    job("integration-kore"),
    job("integration-harness"),
    job("integration"),
  ],
  checkJobs = [job("check")],
  extraJobs = {},
}: {
  integrationRuns?: ReturnType<typeof runList>;
  checkRuns?: ReturnType<typeof runList>;
  integrationJobs?: ReturnType<typeof job>[];
  checkJobs?: ReturnType<typeof job>[];
  extraJobs?: Record<string, ReturnType<typeof jobs>>;
} = {}) {
  return {
    integrationRuns,
    checkRuns,
    jobs: {
      [INT]: jobs(...integrationJobs),
      [CHECK]: jobs(...checkJobs),
      ...extraJobs,
    },
  };
}

function wait(
  data: unknown,
  env: Record<string, string> = {},
): { status: number | null; stdout: string; stderr: string; calls: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "harness-release-gate-wait-"));
  try {
    const dataPath = join(dir, "data.json");
    const logPath = join(dir, "calls.log");
    writeFileSync(dataPath, JSON.stringify(data));
    writeFileSync(logPath, "");
    writeFileSync(join(dir, "gh"), FAKE_GH);
    chmodSync(join(dir, "gh"), 0o755);
    const result = spawnSync("bash", [join(repo, SCRIPT)], {
      cwd: dir,
      env: cleanGitEnv({
        ...process.env,
        PATH: `${dir}:${process.env.PATH ?? ""}`,
        GH_REPO: "corekraft/kore",
        SHA,
        RELEASE_GATE_TIMEOUT_SECONDS: "0",
        RELEASE_GATE_POLL_SECONDS: "0",
        FAKE_DATA: dataPath,
        FAKE_LOG: logPath,
        ...env,
      }),
      encoding: "utf8",
    });
    return {
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
      calls: readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const passedLine = `Commit ${SHA} passed integration.yml integration-kore, integration.yml integration-harness and check.yml check.\n`;

const timedOut = (waiting: string) =>
  `::error::The release gate timed out after 0 seconds on commit ${SHA}: ${waiting}. Inspect the push runs of integration.yml and check.yml on ${SHA}, fix what blocks them, or rerun the release.\n`;

const concluded = (workflow: string, name: string, conclusion: string) =>
  `::error::${workflow} job ${name} concluded ${conclusion} on commit ${SHA}. Open the job in the push run, fix what failed, and push the commit again.\n`;

describe("the release gate wait script", () => {
  it("passes when integration-kore, integration-harness and check all succeed", () => {
    const result = wait(fixture());

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("ignores the integration summary job that the path filter can make green", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore"),
          job("integration-harness"),
          job("integration", "completed", "failure"),
        ],
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
  });

  it("fails at once and names the job when integration-kore fails", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore", "completed", "failure"),
          job("integration-harness"),
          job("integration"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      concluded("integration.yml", "integration-kore", "failure"),
    );
  });

  it("fails at once when integration-harness has conclusion skipped", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore"),
          job("integration-harness", "completed", "skipped"),
          job("integration"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      concluded("integration.yml", "integration-harness", "skipped"),
    );
  });

  it("fails at once when check has conclusion cancelled", () => {
    const result = wait(
      fixture({ checkJobs: [job("check", "completed", "cancelled")] }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(concluded("check.yml", "check", "cancelled"));
  });
});

describe("the release gate wait script time limit", () => {
  it("fails at the time limit naming a required job that still runs", () => {
    const result = wait(
      fixture({ checkJobs: [job("check", "in_progress", null)] }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(`check.yml job check is still in_progress`),
    );
  });

  it("fails at the time limit when no push run exists for either workflow", () => {
    const result = wait(
      fixture({ integrationRuns: runList(), checkRuns: runList() }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(
        `integration.yml has no push run on ${SHA}; check.yml has no push run on ${SHA}`,
      ),
    );
  });

  it("fails at the time limit naming a required job that is missing", () => {
    const result = wait(
      fixture({
        integrationJobs: [job("integration-kore"), job("integration")],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut("integration.yml job integration-harness is missing"),
    );
  });
});

describe("the release gate wait script run matching", () => {
  it("ignores a run of another commit and a fork run, and uses the newest matching push run", () => {
    const older = 104;
    const newer = 105;
    const wrongCommit = 106;
    const fork = 107;
    const result = wait(
      fixture({
        integrationRuns: runList(
          run(wrongCommit, { head: OTHER }),
          run(fork, { repository: FORK_REPO }),
          run(older),
          run(newer),
        ),
        extraJobs: {
          [older]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
            job("integration"),
          ),
          [newer]: jobs(
            job("integration-kore"),
            job("integration-harness"),
            job("integration"),
          ),
          [wrongCommit]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
          ),
          [fork]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
          ),
        },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
  });

  it("fails at the time limit when only a run of another commit and a fork run exist", () => {
    const wrongCommit = 106;
    const fork = 107;
    const result = wait(
      fixture({
        integrationRuns: runList(
          run(wrongCommit, { head: OTHER }),
          run(fork, { repository: FORK_REPO }),
        ),
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(`integration.yml has no push run on ${SHA}`),
    );
  });
});
