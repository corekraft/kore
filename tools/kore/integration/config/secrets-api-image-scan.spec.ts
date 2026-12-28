import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const JOB = "secrets-api-image";
const SCAN = /tools\/image-secret-scan\/cli\.py/;
const CHECK = /grep -qxF "\$name \$sum"/;
const PUSH = /mise exec -- crane push "\$file"/;

async function releaseWorkflow(): Promise<string> {
  return readFile(
    join(await findRoot(), ".github/workflows/release.yaml"),
    "utf8",
  );
}

function jobText(workflow: string, name: string): string {
  const header = `\n  ${name}:\n`;
  const start = workflow.indexOf(header);
  assert.ok(start >= 0, `the release workflow has a job named ${name}`);
  const body = workflow.slice(start + header.length);
  const next = body.search(/^  [a-z][a-z-]*:$/m);
  return next < 0 ? body : body.slice(0, next);
}

function steps(job: string): string[] {
  return job.split(/\n(?= {6}- )/);
}

function stepIndex(job: string, pattern: RegExp): number {
  return steps(job).findIndex((step) => pattern.test(step));
}

function scanViolations(job: string): string[] {
  const violations: string[] = [];
  const scan = stepIndex(job, SCAN);
  const check = stepIndex(job, CHECK);
  const push = stepIndex(job, PUSH);
  if (scan < 0) {
    violations.push(
      "the job scans the saved image file with tools/image-secret-scan/cli.py",
    );
  }
  if (push < 0) {
    violations.push("the job pushes the saved image file with crane push");
  }
  if (scan >= 0 && push >= 0 && push < scan) {
    violations.push("the job pushes before it scans");
  }
  if (scan >= 0 && push >= 0 && !(scan < check && check < push)) {
    violations.push(
      "the job checks that the scan passed the file before it pushes the file",
    );
  }
  if (scan >= 0) {
    const scanStep = steps(job)[scan] ?? "";
    if (/continue-on-error/.test(scanStep)) {
      violations.push("the scan step lets a finding go on");
    }
    if (!scanStep.includes('args+=("$name=$SCAN_DIR/$name.tar")')) {
      violations.push("the scan reads the file that the job pushes");
    }
  }
  return violations;
}

function withPushBeforeScan(job: string): string {
  const list = steps(job);
  const [push = ""] = list.splice(stepIndex(job, PUSH), 1);
  list.splice(
    list.findIndex((step) => SCAN.test(step)),
    0,
    push,
  );
  return list.join("\n");
}

function withoutScan(job: string): string {
  return steps(job)
    .filter((step) => !SCAN.test(step))
    .join("\n");
}

function withScanAllowedToFail(job: string): string {
  return steps(job)
    .map((step) =>
      SCAN.test(step)
        ? step.replace("        run: |", "        continue-on-error: true\n        run: |")
        : step,
    )
    .join("\n");
}

function withoutShaCheck(job: string): string {
  return steps(job)
    .filter((step) => !CHECK.test(step))
    .join("\n");
}

test("the image job scans every saved image file, checks that the scan passed each one, and only then pushes them", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.deepEqual(scanViolations(job), []);
});

test("the job refuses a copy whose push step comes before the scan step", async () => {
  const copy = withPushBeforeScan(jobText(await releaseWorkflow(), JOB));
  const violations = scanViolations(copy);
  assert.ok(
    violations.includes("the job pushes before it scans"),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the job refuses a copy with no scan step", async () => {
  const copy = withoutScan(jobText(await releaseWorkflow(), JOB));
  const violations = scanViolations(copy);
  assert.ok(
    violations.includes(
      "the job scans the saved image file with tools/image-secret-scan/cli.py",
    ),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the job refuses a copy whose scan step can fail without stopping the job", async () => {
  const copy = withScanAllowedToFail(jobText(await releaseWorkflow(), JOB));
  const violations = scanViolations(copy);
  assert.ok(
    violations.includes("the scan step lets a finding go on"),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the job refuses a copy with no check that the scan passed the file it pushes", async () => {
  const copy = withoutShaCheck(jobText(await releaseWorkflow(), JOB));
  const violations = scanViolations(copy);
  assert.ok(
    violations.includes(
      "the job checks that the scan passed the file before it pushes the file",
    ),
    `the copy is refused: ${violations.join("; ")}`,
  );
});
