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
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const START = ".github/scripts/start-release-checks.sh";
const BRANCH = "release-please--branches--main";
const HEAD = "1".repeat(40);
const OLD = "0".repeat(40);
const FORK = "2".repeat(40);
const OWN_REPO = { full_name: "corekraft/kore" };
const FORK_REPO = { full_name: "someone/kore" };

const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_LOG"
case "$1" in
  pr) printf '%s\\n' "$FAKE_PRS" ;;
  run) cat > /dev/null; if [ "$FAKE_CANCEL_FAILS" = 1 ]; then exit 1; fi ;;
  api)
    case "$*" in
      *status=queued*) printf '%s\\n' "$FAKE_OLD_RUNS" ;;
      *status=in_progress*) printf '%s\\n' '{"workflow_runs":[]}' ;;
      *integration.yml*) printf '%s\\n' "$FAKE_INTEGRATION_RUNS" ;;
      *check.yml*) printf '%s\\n' "$FAKE_CHECK_RUNS" ;;
      *) printf '%s\\n' '{"total_count":0}' ;;
    esac ;;
esac
`;

let fakeBin = "";
let fakeLog = "";

beforeAll(() => {
  fakeBin = mkdtempSync(join(tmpdir(), "harness-fake-gh-"));
  fakeLog = join(fakeBin, "calls.log");
  writeFileSync(join(fakeBin, "gh"), FAKE_GH);
  chmodSync(join(fakeBin, "gh"), 0o755);
});

afterAll(() => rmSync(fakeBin, { recursive: true, force: true }));

function openReleasePull(number: number, title: string, headRefOid: string) {
  return {
    number,
    title,
    url: `https://github.com/corekraft/kore/pull/${number}`,
    headRefOid,
    isCrossRepository: false,
  };
}

function start(env: Record<string, string>) {
  writeFileSync(fakeLog, "");
  const childEnv = cleanGitEnv({
    ...process.env,
    PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
    GH_REPO: "corekraft/kore",
    FAKE_LOG: fakeLog,
    FAKE_PRS: JSON.stringify([{ headRefOid: HEAD, isCrossRepository: false }]),
    FAKE_OLD_RUNS: '{"workflow_runs":[]}',
    FAKE_CHECK_RUNS: '{"total_count":0}',
    FAKE_INTEGRATION_RUNS: '{"total_count":0}',
    ...env,
  });
  const run = spawnSync("bash", [join(repo, START)], {
    cwd: fakeBin,
    env: childEnv,
    encoding: "utf8",
  });
  const calls = readFileSync(fakeLog, "utf8").trim().split("\n");
  return { ...run, calls };
}

describe("the release checks start script", () => {
  it("starts check and integration on the branch, at the head of the open release pull request", () => {
    const run = start({});
    expect(run.status, run.stderr).toBe(0);
    expect(run.calls).toContain(`workflow run check.yml --ref ${BRANCH}`);
    expect(run.calls).toContain(`workflow run integration.yml --ref ${BRANCH}`);
  });

  it("cancels the queued runs of an older head and keeps the runs of the head", () => {
    const run = start({
      FAKE_OLD_RUNS: JSON.stringify({
        workflow_runs: [
          { id: 11, head_sha: OLD, head_repository: OWN_REPO },
          { id: 12, head_sha: HEAD, head_repository: OWN_REPO },
        ],
      }),
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.calls).toContain("run cancel 11");
    expect(run.calls).not.toContain("run cancel 12");
  });

  it("a refused cancel prints a warning and still starts both workflows", () => {
    const run = start({
      FAKE_CANCEL_FAILS: "1",
      FAKE_OLD_RUNS: JSON.stringify({
        workflow_runs: [{ id: 11, head_sha: OLD, head_repository: OWN_REPO }],
      }),
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("::warning::gh run cancel refused run 11");
    expect(run.calls).toContain(`workflow run check.yml --ref ${BRANCH}`);
    expect(run.calls).toContain(`workflow run integration.yml --ref ${BRANCH}`);
  });

  it("starts no run of a workflow that already runs on the head", () => {
    const run = start({ FAKE_INTEGRATION_RUNS: '{"total_count":1}' });
    expect(run.status, run.stderr).toBe(0);
    expect(run.calls).toContain(`workflow run check.yml --ref ${BRANCH}`);
    expect(run.calls.some((c) => c.startsWith("workflow run integration.yml"))).toBe(
      false,
    );
  });

  it("does nothing without an open release pull request, and says so", () => {
    const run = start({ FAKE_PRS: "[]" });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("No open release pull request");
    expect(run.calls.some((c) => c.startsWith("workflow run"))).toBe(false);
  });

  it("refuses two open release pull requests, prints the number of each, and starts and cancels nothing", () => {
    const run = start({
      FAKE_PRS: JSON.stringify([
        openReleasePull(3801, "chore(main): release 1.2.0", HEAD),
        openReleasePull(3802, "chore(main): release 1.2.1", OLD),
      ]),
      FAKE_OLD_RUNS: JSON.stringify({
        workflow_runs: [{ id: 11, head_sha: OLD, head_repository: OWN_REPO }],
      }),
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("#3801");
    expect(run.stderr).toContain("#3802");
    expect(run.stderr).toContain("release-please keeps one");
    expect(run.stderr).toContain("Close the extra ones");
    expect(run.calls.some((c) => c.startsWith("workflow run"))).toBe(false);
    expect(run.calls.some((c) => c.startsWith("run cancel"))).toBe(false);
  });
});

describe("the release checks start script with both workflows on the head", () => {
  it("starts no run when check and integration both run on the head already", () => {
    const run = start({
      FAKE_CHECK_RUNS: '{"total_count":1}',
      FAKE_INTEGRATION_RUNS: '{"total_count":1}',
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("check.yml already runs on");
    expect(run.stdout).toContain("integration.yml already runs on");
    expect(run.calls.some((c) => c.startsWith("workflow run"))).toBe(false);
  });
});

describe("the release checks start script cancels each older run", () => {
  it("a cancel reads nothing from the list of older runs, so every older run of this repository is cancelled", () => {
    const run = start({
      FAKE_OLD_RUNS: JSON.stringify({
        workflow_runs: [
          { id: 11, head_sha: OLD, head_repository: OWN_REPO },
          { id: 12, head_sha: OLD, head_repository: OWN_REPO },
        ],
      }),
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.calls).toContain("run cancel 11");
    expect(run.calls).toContain("run cancel 12");
  });

  it("keeps a fork run of the same branch name, and cancels only the older runs of this repository", () => {
    const run = start({
      FAKE_OLD_RUNS: JSON.stringify({
        workflow_runs: [
          { id: 11, head_sha: OLD, head_repository: OWN_REPO },
          { id: 13, head_sha: OLD, head_repository: FORK_REPO },
        ],
      }),
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.calls).toContain("run cancel 11");
    expect(run.calls).not.toContain("run cancel 13");
  });
});

describe("the release checks start script with a fork pull request", () => {
  it("ignores a fork pull request of the same branch name, so no run starts on its head", () => {
    const run = start({
      FAKE_PRS: JSON.stringify([
        { headRefOid: FORK, isCrossRepository: true },
        { headRefOid: HEAD, isCrossRepository: false },
      ]),
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.calls.some((c) => c.includes(FORK))).toBe(false);
    expect(run.calls).toContain(`workflow run check.yml --ref ${BRANCH}`);
    expect(run.calls).toContain(`workflow run integration.yml --ref ${BRANCH}`);
  });

  it("with only a fork pull request of the branch name, does nothing and says so", () => {
    const run = start({
      FAKE_PRS: JSON.stringify([{ headRefOid: FORK, isCrossRepository: true }]),
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("No open release pull request");
    expect(run.calls.some((c) => c.startsWith("workflow run"))).toBe(false);
  });
});
