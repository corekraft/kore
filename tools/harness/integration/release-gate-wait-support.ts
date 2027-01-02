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
import {
  CHECK,
  GROUP,
  INT,
  OWN_REPO,
  PENDING_LABEL,
  RELEASE_BRANCH,
  SHA,
} from "./release-gate-wait-constants-support.js";

export * from "./release-gate-wait-constants-support.js";
export * from "./release-gate-wait-messages-support.js";

const FIXTURE_OVERLAY = { name: "local", features: { "main-group-run": false } };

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
page=1
case "$url" in *'?page='* | *'&page='*) page="\${url##*page=}" ;; esac
key="$(jq -r --arg url "$url" --arg page "$page" '
  if ($url | contains("/pulls?")) then "pulls" + (if $page == "1" then "" else "@" + $page end)
  elif ($url | contains("/actions/workflows/integration.yml/runs")) then
    "integrationRuns" + (($url | sub(".*head_sha="; "") | sub("&.*$"; "")) as $sha | if $sha == $ENV.SHA then "" else "@" + $sha end)
  elif ($url | contains("/actions/workflows/check.yml/runs")) then
    "checkRuns" + (($url | sub(".*head_sha="; "") | sub("&.*$"; "")) as $sha | if $sha == $ENV.SHA then "" else "@" + $sha end)
  elif ($url | contains("/actions/workflows/main-suite.yml/runs")) then
    "groupRuns" + (($url | sub(".*head_sha="; "") | sub("&.*$"; "")) as $sha | if $sha == $ENV.SHA then "" else "@" + $sha end)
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
jq -c --arg k "$key" --argjson first "$(( (page - 1) * 100 ))" '
  if ($k | startswith("pulls")) then ((.pulls // [])[$first:($first + 100)])
  elif ($k | startswith("jobs-")) then (($k | sub("^jobs-"; "")) as $id | (.jobs[$id] // {"total_count": 0, "jobs": []}))
  else (.runs[$k] // {"total_count": 0, "workflow_runs": []})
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

type RunList = ReturnType<typeof runList>;

export type PullState = "open" | "merged" | "tagged";

export type PendingPull = {
  number: number;
  state: "open" | "closed";
  merged_at: string | null;
  labels: { name: string }[];
  head: { ref: string; repo: { full_name: string } | null };
  merge: string | null;
  integrationRuns: RunList;
  checkRuns: RunList;
  groupRuns: RunList;
};

export function pull(
  number: number,
  merge: string | null,
  options: {
    state?: PullState;
    head?: PendingPull["head"];
    integrationRuns?: RunList;
    checkRuns?: RunList;
    groupRuns?: RunList;
  } = {},
): PendingPull {
  const state = options.state ?? "merged";
  return {
    number,
    state: state === "open" ? "open" : "closed",
    merged_at: state === "open" ? null : "2027-01-01T00:00:00Z",
    labels: state === "tagged" ? [] : [{ name: PENDING_LABEL }],
    head: options.head ?? { ref: RELEASE_BRANCH, repo: OWN_REPO },
    merge,
    integrationRuns: options.integrationRuns ?? runList(),
    checkRuns: options.checkRuns ?? runList(),
    groupRuns: options.groupRuns ?? runList(),
  };
}

export function fixture({
  integrationRuns = runList(run(INT)),
  checkRuns = runList(run(CHECK)),
  groupRuns = runList(),
  integrationJobs = [
    job("integration-kore"),
    job("integration-harness"),
    job("integration"),
  ],
  checkJobs = [job("check")],
  groupJobs = [job("group-run")],
  extraJobs = {},
  faults = {},
  pulls = [],
}: {
  integrationRuns?: RunList;
  checkRuns?: RunList;
  groupRuns?: RunList;
  integrationJobs?: ReturnType<typeof job>[];
  checkJobs?: ReturnType<typeof job>[];
  groupJobs?: ReturnType<typeof job>[];
  extraJobs?: Record<string, ReturnType<typeof jobs>>;
  faults?: Record<string, Fault[]>;
  pulls?: PendingPull[];
} = {}) {
  const pendingRuns = Object.fromEntries(
    pulls.flatMap((pending) =>
      pending.merge === null
        ? []
        : [
            [`integrationRuns@${pending.merge}`, pending.integrationRuns],
            [`checkRuns@${pending.merge}`, pending.checkRuns],
            [`groupRuns@${pending.merge}`, pending.groupRuns],
          ],
    ),
  );
  return {
    pulls: pulls.map((pending) => ({
      number: pending.number,
      state: pending.state,
      merged_at: pending.merged_at,
      labels: pending.labels,
      head: pending.head,
      merge_commit_sha: pending.merge,
    })),
    runs: {
      integrationRuns,
      checkRuns,
      groupRuns,
      ...pendingRuns,
    },
    jobs: {
      [INT]: jobs(...integrationJobs),
      [CHECK]: jobs(...checkJobs),
      [GROUP]: jobs(...groupJobs),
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
    const overlayPath = join(dir, "overlay.json");
    writeFileSync(overlayPath, JSON.stringify(FIXTURE_OVERLAY));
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
      RELEASE_GATE_OVERLAY: overlayPath,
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

export const greenIntegration = jobs(
  job("integration-kore"),
  job("integration-harness"),
  job("integration"),
);
