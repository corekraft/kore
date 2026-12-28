import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  PUSH as PUSH_STEP,
  SCAN_CHECK,
  linesIn,
  pushCount,
  runSteps,
  withWorld,
} from "./secrets-api-image-support.js";

const BUILD = "build-secrets-api-image";
const JOB = "release";
const SCAN = /tools\/image-secret-scan\/cli\.py/;
const UPLOAD = /uses: actions\/upload-artifact/;
const DOWNLOAD = /uses: actions\/download-artifact/;
const CHECK = /grep -qxF "\$name \$sum"/;
const PUSH = /mise exec -- crane push "\$file"/;

interface Jobs {
  build: string;
  publish: string;
}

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

async function releaseJobs(): Promise<Jobs> {
  const workflow = await releaseWorkflow();
  return { build: jobText(workflow, BUILD), publish: jobText(workflow, JOB) };
}

function steps(job: string): string[] {
  return job.split(/\n(?= {6}- )/);
}

function stepIndex(job: string, pattern: RegExp): number {
  return steps(job).findIndex((step) => pattern.test(step));
}

function jobEnv(job: string): string {
  const start = job.indexOf("    env:\n");
  const end = job.indexOf("    steps:\n");
  assert.ok(
    start >= 0 && end > start,
    "the job has an env block before its steps",
  );
  return job.slice(start, end);
}

function scanViolations({ build, publish }: Jobs): string[] {
  const violations: string[] = [];
  const scan = stepIndex(build, SCAN);
  const upload = stepIndex(build, UPLOAD);
  const download = stepIndex(publish, DOWNLOAD);
  const check = stepIndex(publish, CHECK);
  const push = stepIndex(publish, PUSH);
  if (scan < 0) {
    violations.push(
      "the build job scans the saved image file with tools/image-secret-scan/cli.py",
    );
  }
  if (upload < 0 || (scan >= 0 && upload < scan)) {
    violations.push(
      "the build job uploads each image file only after the scan passed it",
    );
  }
  if (stepIndex(build, PUSH) >= 0) {
    violations.push(
      "the build job pushes an image, so it holds no registry right",
    );
  }
  if (push < 0) {
    violations.push(
      "the release job pushes the downloaded image file with crane push",
    );
  }
  if (download < 0 || (check >= 0 && download > check)) {
    violations.push(
      "the release job downloads the image files before it checks them",
    );
  }
  if (check < 0 || (push >= 0 && check > push)) {
    violations.push(
      "the release job checks that the scan passed each file before it pushes it",
    );
  }
  if (scan >= 0) {
    violations.push(...scanStepViolations(steps(build)[scan] ?? ""));
  }
  return violations;
}

function scanStepViolations(scanStep: string): string[] {
  const violations: string[] = [];
  if (/continue-on-error/.test(scanStep)) {
    violations.push("the scan step lets a finding go on");
  }
  if (!scanStep.includes('args+=("$name=$SCAN_DIR/$name.tar")')) {
    violations.push("the scan reads the file that the build job uploads");
  }
  return violations;
}

function withPushBeforeScan({ build, publish }: Jobs): Jobs {
  const pushing = steps(publish);
  const [push = ""] = pushing.splice(stepIndex(publish, PUSH), 1);
  const scanning = steps(build);
  scanning.splice(stepIndex(build, SCAN), 0, push);
  return { build: scanning.join("\n"), publish: pushing.join("\n") };
}

function withUploadBeforeScan({ build, publish }: Jobs): Jobs {
  const list = steps(build);
  const [upload = ""] = list.splice(stepIndex(build, UPLOAD), 1);
  list.splice(stepIndex(build, SCAN), 0, upload);
  return { build: list.join("\n"), publish };
}

function withoutScan({ build, publish }: Jobs): Jobs {
  return {
    build: steps(build)
      .filter((step) => !SCAN.test(step))
      .join("\n"),
    publish,
  };
}

function withScanAllowedToFail({ build, publish }: Jobs): Jobs {
  return {
    build: steps(build)
      .map((step) =>
        SCAN.test(step)
          ? step.replace("        run: |", "        continue-on-error: true\n        run: |")
          : step,
      )
      .join("\n"),
    publish,
  };
}

function withoutCheck({ build, publish }: Jobs): Jobs {
  return {
    build,
    publish: steps(publish)
      .filter((step) => !CHECK.test(step))
      .join("\n"),
  };
}

test("the image files are scanned before upload, and each one is checked before it is pushed", async () => {
  assert.deepEqual(scanViolations(await releaseJobs()), []);
});

test("the build job keeps the scanned image files for 30 days, the time in which GitHub permits a rerun", async () => {
  const { build } = await releaseJobs();
  const upload = build.indexOf("name: secrets-api-image-files");
  assert.ok(upload >= 0, "the build job uploads secrets-api-image-files");
  assert.match(build.slice(upload), /^ {10}retention-days: 30$/m);
});

test("a job env names no runner context, because a job env cannot read it, so each job sets the scan folder in a step", async () => {
  const { build, publish } = await releaseJobs();
  assert.doesNotMatch(jobEnv(build), /\$\{\{\s*runner\./);
  assert.doesNotMatch(jobEnv(publish), /\$\{\{\s*runner\./);
});

test("each job sets the scan folder once, before the first step that reads it, so every later step reads the same value", async () => {
  const { build, publish } = await releaseJobs();
  const setFolder = /SCAN_DIR=\$\{\{ runner\.temp \}\}\/image-scan" >> "\$GITHUB_ENV"/;
  for (const job of [build, publish]) {
    assert.equal(
      steps(job).filter((step) => setFolder.test(step)).length,
      1,
      "the job sets the scan folder in exactly one step",
    );
    assert.ok(
      stepIndex(job, setFolder) < stepIndex(job, /\$SCAN_DIR/),
      "the scan folder is set before the first step that reads it",
    );
  }
});

test("the scan check reports a copy whose push step comes before the scan step", async () => {
  const violations = scanViolations(withPushBeforeScan(await releaseJobs()));
  assert.ok(
    violations.includes(
      "the build job pushes an image, so it holds no registry right",
    ),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the scan check reports a copy whose upload step comes before the scan step", async () => {
  const violations = scanViolations(withUploadBeforeScan(await releaseJobs()));
  assert.ok(
    violations.includes(
      "the build job uploads each image file only after the scan passed it",
    ),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the scan check reports a copy with no scan step", async () => {
  const violations = scanViolations(withoutScan(await releaseJobs()));
  assert.ok(
    violations.includes(
      "the build job scans the saved image file with tools/image-secret-scan/cli.py",
    ),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the scan check reports a copy whose scan step can fail without stopping the job", async () => {
  const violations = scanViolations(withScanAllowedToFail(await releaseJobs()));
  assert.ok(
    violations.includes("the scan step lets a finding go on"),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the scan check reports a copy with no check that the scan passed the file it pushes", async () => {
  const violations = scanViolations(withoutCheck(await releaseJobs()));
  assert.ok(
    violations.includes(
      "the release job checks that the scan passed each file before it pushes it",
    ),
    `the copy is refused: ${violations.join("; ")}`,
  );
});

test("the release job refuses a scanned file whose sum the scan did not list, and pushes nothing", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  await withWorld(async (world) => {
    await writeFile(join(world.scan, "scanned"), `secrets-api ${"0".repeat(64)}\n`);
    const run = runSteps(job, [SCAN_CHECK, PUSH_STEP], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(run.stderr, /the scan did not pass the image file/);
    assert.equal(await pushCount(world), 0);
    assert.equal(await linesIn(join(world.scan, "pushed.ndjson")), 0);
  });
});

interface AcceptedEntry {
  path: string;
  reason: string;
}

test("each accepted image entry names the base image digest that the last FROM line of the Dockerfile pins", async () => {
  const root = await findRoot();
  const dockerfile = await readFile(
    join(root, "apps/secrets-api/Dockerfile"),
    "utf8",
  );
  const froms = dockerfile
    .split("\n")
    .filter((line) => line.startsWith("FROM "));
  const lastFrom = froms[froms.length - 1] ?? "";
  const digest = /@(sha256:[0-9a-f]{64})\b/.exec(lastFrom)?.[1];
  assert.ok(
    digest !== undefined,
    `the last FROM line of apps/secrets-api/Dockerfile pins the base image by sha256 digest, but it reads: ${lastFrom}`,
  );
  const accepted: AcceptedEntry[] = JSON.parse(
    await readFile(
      join(root, "apps/secrets-api/image-secret-scan-accepted.json"),
      "utf8",
    ),
  );
  const stale = accepted
    .filter((entry) => !entry.reason.includes(digest))
    .map((entry) => entry.path);
  assert.deepEqual(
    stale,
    [],
    `scan the new image, then renew or remove the entries whose reason does not name ${digest}: ${stale.join(", ")}`,
  );
});
