import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const CHARTS_REPO = "ghcr.io/corekraft/kore/charts";
const IDENTITY =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
const ISSUER = "https://token.actions.githubusercontent.com";
const NAMES = ["chart-a", "chart-b", "chart-c", "chart-d"];

const COSIGN_STUB = `#!/usr/bin/env bash
set -euo pipefail
ref="\${*: -1}"
name="\${ref#*/charts/}"
name="\${name%%[:@]*}"
mkdir -p "$STUB_DIR/running"
if [ -n "\${STUB_BARRIER:-}" ]; then
  touch "$STUB_DIR/running/$name"
  waited=0
  until [ "$(find "$STUB_DIR/running" -type f | wc -l)" -ge "$STUB_BARRIER" ]; do
    sleep 0.05
    waited=$((waited + 1))
    if [ "$waited" -ge 100 ]; then
      echo "cosign verify $name ran alone: the entries are not verified in parallel" >&2
      exit 1
    fi
  done
fi
if [ "\${STUB_FAIL_VERIFY:-}" = "$name" ]; then
  echo "no matching signatures for $name" >&2
  exit 1
fi
echo "$name" >> "$STUB_DIR/verified"
`;

interface Run {
  status: number | null;
  output: string;
}

let root = "";
let cosign = "";

beforeAll(async () => {
  root = await findRoot();
  cosign = join(mkdtempSync(join(tmpdir(), "kore-chart-stubs-")), "cosign");
  writeFileSync(cosign, COSIGN_STUB);
  chmodSync(cosign, 0o755);
});

function digestOf(name: string): string {
  const result = spawnSync(
    "bash",
    ["-c", `printf '%s' ${name} | sha256sum | cut -c1-64`],
    { encoding: "utf8" },
  );
  return `sha256:${result.stdout.trim()}`;
}

function run(
  file: string,
  args: string[],
  dir: string,
  extra: Record<string, string> = {},
): Run {
  const result = spawnSync(join(root, ".github/scripts", file), args, {
    cwd: dir,
    encoding: "utf8",
    timeout: 60_000,
    env: {
      PATH: process.env["PATH"] ?? "",
      HOME: dir,
      STUB_DIR: dir,
      COSIGN: cosign,
      IDENTITY,
      ISSUER,
      GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      ...extra,
    },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function verified(dir: string): string[] {
  const file = join(dir, "verified");
  return existsSync(file)
    ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).sort()
    : [];
}

describe("verify-platform-chart-lock.sh", () => {
  let dir: string;
  let lock: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kore-charts-verify-"));
    lock = join(dir, "platform-charts.lock.json");
    const entries = Object.fromEntries(
      NAMES.map((name) => [
        name,
        {
          chart: `${CHARTS_REPO}/${name}`,
          version: "0.0.0",
          digest: digestOf(name),
          signer: IDENTITY,
        },
      ]),
    );
    writeFileSync(
      lock,
      JSON.stringify({ version: 1, authorizedSigners: [IDENTITY], entries }),
    );
  });

  test("verifies every entry of the lock at the same time", () => {
    const result = run("verify-platform-chart-lock.sh", [lock], dir, {
      STUB_BARRIER: String(NAMES.length),
    });
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(verified(dir), [...NAMES]);
  });

  test("limits the entries it verifies at once to CHART_JOBS", () => {
    const result = run("verify-platform-chart-lock.sh", [lock], dir, {
      CHART_JOBS: "1",
      STUB_BARRIER: "2",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.output, /ran alone/);
  });

  test("fails and names the chart whose entry does not verify", () => {
    const result = run("verify-platform-chart-lock.sh", [lock], dir, {
      STUB_FAIL_VERIFY: "chart-d",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.output, /::error[^\n]*chart-d/);
    assert.doesNotMatch(result.output, /::error[^\n]*chart-a/);
  });

  test("prints the log of each entry in one block", () => {
    const result = run("verify-platform-chart-lock.sh", [lock], dir);
    assert.equal(
      result.output.match(/^::group::chart-[a-d]$/gm)?.length,
      NAMES.length,
    );
    assert.equal(result.output.match(/^::endgroup::$/gm)?.length, NAMES.length);
  });

  test("tells the writer which lock to pass when it gets none", () => {
    const result = run("verify-platform-chart-lock.sh", [], dir);
    assert.notEqual(result.status, 0);
    assert.match(
      result.output,
      /usage: .*verify-platform-chart-lock\.sh <lock>/,
    );
  });
});

describe("record-step-time.sh", () => {
  test("appends the seconds a step took to the job summary", () => {
    const dir = mkdtempSync(join(tmpdir(), "kore-charts-time-"));
    const result = run("record-step-time.sh", ["Log in", "0"], dir);
    assert.equal(result.status, 0, result.output);
    expect(readFileSync(join(dir, "summary.md"), "utf8")).toMatch(
      /^- Log in: \d+s\n$/,
    );
  });

  test("tells the writer which arguments to pass when it gets none", () => {
    const dir = mkdtempSync(join(tmpdir(), "kore-charts-time-"));
    const result = run("record-step-time.sh", [], dir);
    assert.notEqual(result.status, 0);
    assert.match(result.output, /usage: .*record-step-time\.sh <label>/);
  });
});
