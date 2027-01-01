import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const SCRIPT = ".github/scripts/wait-release-gate.sh";
export const SHA = "1".repeat(40);
export const OTHER = "2".repeat(40);
const OWN_REPO = { full_name: "corekraft/kore" };
export const FORK_REPO = { full_name: "someone/kore" };
const INT = 101;
const CHECK = 202;

const FAKE_DATE = `#!/usr/bin/env bash
set -euo pipefail
counter="$FAKE_COUNTS/date"
count=0
if [ -f "$counter" ]; then count="$(cat "$counter")"; fi
printf '%s' "$((count + 1))" > "$counter"
printf '%s\\n' "$count"
`;

const FAKE_SLEEP = `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$1" >> "$FAKE_SLEEP_LOG"
exit 0
`;

const FAKE_GH = `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "$FAKE_LOG"
url="$2"
key="$(jq -r --arg url "$url" '
  if ($url | test("/actions/workflows/integration.yml/runs")) then "integrationRuns"
  elif ($url | test("/actions/workflows/check.yml/runs")) then "checkRuns"
  else ($url | capture("/actions/runs/(?<id>[0-9]+)/jobs").id) as $id
    | "jobs-" + $id
  end
' "$FAKE_DATA")"
counter="$FAKE_COUNTS/$key"
count=0
if [ -f "$counter" ]; then count="$(cat "$counter")"; fi
printf '%s' "$((count + 1))" > "$counter"
fault="$(jq -c --arg k "$key" --argjson n "$count" '.faults[$k][$n] // empty' "$FAKE_DATA")"
if [ -n "$fault" ]; then
  kind="$(jq -r .kind <<<"$fault")"
  case "$kind" in
    api-error)
      jq -r '.message // "GitHub API failed"' <<<"$fault" >&2
      exit 1
      ;;
    warning)
      jq -r '.message // "hint from GitHub"' <<<"$fault" >&2
      ;;
    raw)
      jq -r .body <<<"$fault"
      exit 0
      ;;
  esac
fi
jq -c --arg k "$key" '
  if $k == "integrationRuns" then .integrationRuns
  elif $k == "checkRuns" then .checkRuns
  else ($k | sub("^jobs-"; "")) as $id
    | (.jobs[$id] // {"total_count": 0, "jobs": []})
  end
' "$FAKE_DATA"
`;

export function run(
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

export function runList(...runs: ReturnType<typeof run>[]) {
  return { total_count: runs.length, workflow_runs: runs };
}

export function job(
  name: string,
  status = "completed",
  conclusion: string | null = "success",
) {
  return { name, status, conclusion };
}

export function jobs(...list: ReturnType<typeof job>[]) {
  return { total_count: list.length, jobs: list };
}

type Fault =
  | { kind: "api-error"; message?: string }
  | { kind: "warning"; message?: string }
  | { kind: "raw"; body: string };

export function fixture({
  integrationRuns = runList(run(INT)),
  checkRuns = runList(run(CHECK)),
  integrationJobs = [
    job("integration-kore"),
    job("integration-harness"),
    job("integration"),
  ],
  checkJobs = [job("check")],
  extraJobs = {},
  faults = {},
}: {
  integrationRuns?: ReturnType<typeof runList>;
  checkRuns?: ReturnType<typeof runList>;
  integrationJobs?: ReturnType<typeof job>[];
  checkJobs?: ReturnType<typeof job>[];
  extraJobs?: Record<string, ReturnType<typeof jobs>>;
  faults?: Record<string, Fault[]>;
} = {}) {
  return {
    integrationRuns,
    checkRuns,
    jobs: {
      [INT]: jobs(...integrationJobs),
      [CHECK]: jobs(...checkJobs),
      ...extraJobs,
    },
    faults,
  };
}

export function wait(
  data: unknown,
  env: Record<string, string> = {},
  options: { unset?: string[] } = {},
): {
  status: number | null;
  stdout: string;
  stderr: string;
  calls: string[];
  sleeps: string[];
} {
  const dir = mkdtempSync(join(tmpdir(), "harness-release-gate-wait-"));
  try {
    const dataPath = join(dir, "data.json");
    const logPath = join(dir, "calls.log");
    const sleepLogPath = join(dir, "sleeps.log");
    const countsPath = join(dir, "counts");
    mkdirSync(countsPath);
    writeFileSync(dataPath, JSON.stringify(data));
    writeFileSync(logPath, "");
    writeFileSync(sleepLogPath, "");
    writeFileSync(join(dir, "gh"), FAKE_GH);
    writeFileSync(join(dir, "date"), FAKE_DATE);
    writeFileSync(join(dir, "sleep"), FAKE_SLEEP);
    chmodSync(join(dir, "gh"), 0o755);
    chmodSync(join(dir, "date"), 0o755);
    chmodSync(join(dir, "sleep"), 0o755);
    const scriptEnv: Record<string, string | undefined> = {
      ...process.env,
      PATH: `${dir}:${process.env.PATH ?? ""}`,
      GH_REPO: "corekraft/kore",
      SHA,
      RELEASE_GATE_TIMEOUT_SECONDS: "0",
      RELEASE_GATE_POLL_SECONDS: "0",
      FAKE_DATA: dataPath,
      FAKE_LOG: logPath,
      FAKE_COUNTS: countsPath,
      FAKE_SLEEP_LOG: sleepLogPath,
      ...env,
    };
    for (const name of options.unset ?? []) {
      delete scriptEnv[name];
    }
    const result = spawnSync("bash", [join(repo, SCRIPT)], {
      cwd: dir,
      env: cleanGitEnv(scriptEnv),
      encoding: "utf8",
    });
    return {
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
      calls: readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean),
      sleeps: readFileSync(sleepLogPath, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const passedLine = `Commit ${SHA} passed integration.yml integration-kore, integration.yml integration-harness and check.yml check.\n`;

export const timedOut = (waiting: string) =>
  `::error::The release gate timed out after 0 seconds on commit ${SHA}: ${waiting}. Inspect the push runs of integration.yml and check.yml on ${SHA}, fix what blocks them, or rerun the release.\n`;

export const cancelledRun = (
  workflow: string,
  name: string,
  conclusion: string,
) =>
  `::error::${workflow} job ${name} concluded ${conclusion} in a cancelled run on commit ${SHA}. The session that merges a batch cancels the push runs of each commit except the last one. If ${SHA} is not the last commit of its batch, there is nothing to do: the release run of the last commit goes on. If ${SHA} is the last one, rerun the cancelled run, then start release.yaml again.\n`;

export const concluded = (workflow: string, name: string, conclusion: string) =>
  `::error::${workflow} job ${name} concluded ${conclusion} on commit ${SHA}. Get the job green on this commit, then start release.yaml again; a fix needs a new commit.\n`;

export const skippedJob = (workflow: string, name: string) =>
  `::error::${workflow} job ${name} was skipped on commit ${SHA}. The release needs a job that ran. Open the push run and look for the cause. If a job before it failed, rerun the failed jobs of that run, then start release.yaml again. If a condition skipped the job, repair the condition in a new commit; the release run of that commit starts by itself.\n`;
