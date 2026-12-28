import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  JOB,
  LOCK_WRITE,
  MISMATCH_FIX,
  PUSH,
  READ_FIX,
  RELEASE_CHECK,
  REGISTRY_CHECK,
  SCAN_CHECK,
  jobText,
  linesIn,
  pushCount,
  releaseWorkflow,
  rerunWorld,
  runSteps,
  stepOf,
  stepPosition,
  tagKey,
  withWorld,
} from "./secrets-api-image-support.js";

test("the release job refuses a release that already holds the lock file, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const check = stepPosition(job, RELEASE_CHECK);
  assert.ok(check >= 0, `the release job has the step ${RELEASE_CHECK}`);
  assert.ok(check < stepPosition(job, PUSH), "the check comes before the push");
  assert.match(
    stepOf(job, RELEASE_CHECK),
    /gh release view "\$TAG" --json assets[\s\S]*grep -qx secrets-api-image\.lock\.json[\s\S]*already holds secrets-api-image\.lock\.json/,
  );
  await withWorld(async (world) => {
    await writeFile(join(world.release, "assets"), "secrets-api-image.lock.json\n");
    const run = runSteps(job, [RELEASE_CHECK], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(
      run.stderr,
      /already holds secrets-api-image\.lock\.json, so nothing is pushed/,
    );
    assert.match(run.stderr, /Release a new tag to ship a new image\./);
    assert.equal(await pushCount(world), 0);
  });
});

test("the release job refuses an unclear answer from the release, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.ok(
    stepPosition(job, RELEASE_CHECK) < stepPosition(job, PUSH),
    "the check comes before the push",
  );
  assert.match(
    stepOf(job, RELEASE_CHECK),
    /if ! listing="\$\(gh release view[\s\S]*cannot read the assets of release \$TAG/,
  );
  await withWorld(async (world) => {
    await writeFile(join(world.release, "unreadable"), "");
    const run = runSteps(job, [RELEASE_CHECK], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(
      run.stderr,
      /cannot read the assets of release v1\.2\.3, so nothing is pushed/,
    );
    assert.equal(await pushCount(world), 0);
  });
});

test("the release job refuses a registry tag that names another digest than the scanned file, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const check = stepPosition(job, REGISTRY_CHECK);
  assert.ok(check >= 0, `the release job has the step ${REGISTRY_CHECK}`);
  assert.ok(check < stepPosition(job, PUSH), "the check comes before the push");
  assert.match(
    stepOf(job, REGISTRY_CHECK),
    /crane digest "\$ref:\$TAG"[\s\S]*crane digest --tarball "\$file"[\s\S]*Release a new tag to ship a new image/,
  );
  await withWorld(async (world) => {
    await writeFile(join(world.registry, tagKey()), `sha256:${"0".repeat(64)}\n`);
    const run = runSteps(job, [REGISTRY_CHECK], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(run.stderr, /Release a new tag to ship a new image/);
    assert.equal(await pushCount(world), 0);
  });
});

test("the release job refuses an unclear answer from the registry, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.ok(
    stepPosition(job, REGISTRY_CHECK) < stepPosition(job, PUSH),
    "the check comes before the push",
  );
  assert.match(
    stepOf(job, REGISTRY_CHECK),
    /grep -qE '\(MANIFEST_UNKNOWN\|NAME_UNKNOWN\):' "\$err"[\s\S]*could not read \$ref:\$TAG/,
  );
  assert.doesNotMatch(stepOf(job, REGISTRY_CHECK), /not found/);
  await withWorld(async (world) => {
    await writeFile(join(world.registry, "unreadable"), "");
    const run = runSteps(job, [REGISTRY_CHECK], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(run.stderr, /could not read .+ from the registry, so nothing is pushed/);
    assert.match(run.stderr, new RegExp(`then ${READ_FIX}`));
    assert.equal(await pushCount(world), 0);
  });
});

test("the release job refuses an error that says not found but names no registry code, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  await withWorld(async (world) => {
    await writeFile(join(world.registry, "missing-binary"), "");
    const run = runSteps(job, [REGISTRY_CHECK], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(run.stderr, /could not read .+ from the registry, so nothing is pushed/);
    assert.equal(await pushCount(world), 0);
  });
});

test("the release job accepts a NAME_UNKNOWN answer as an absent tag, and records no tag as present", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  await withWorld(async (world) => {
    await writeFile(join(world.registry, "name-unknown"), "");
    const run = runSteps(job, [REGISTRY_CHECK], world);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(await linesIn(join(world.scan, "present.txt")), 0);
  });
});

test("the release job names itself in the message for a release it cannot read", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.doesNotMatch(job, /secrets-api-image cannot read/);
  await withWorld(async (world) => {
    await writeFile(join(world.release, "unreadable"), "");
    const run = runSteps(job, [RELEASE_CHECK], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(
      run.stderr,
      /^the release job cannot read the assets of release v1\.2\.3, so nothing is pushed/m,
    );
  });
});

test("the failed read of the release and the failed read of the registry, before the push, each name the fix", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  for (const name of [RELEASE_CHECK, REGISTRY_CHECK]) {
    assert.match(
      stepOf(job, name),
      new RegExp(READ_FIX),
      `the step ${name} names the fix of each refusal`,
    );
  }
  await withWorld(async (world) => {
    await writeFile(join(world.release, "unreadable"), "");
    await writeFile(join(world.registry, "unreadable"), "");
    for (const name of [RELEASE_CHECK, REGISTRY_CHECK]) {
      const run = runSteps(job, [name], world);
      assert.notEqual(run.status, 0, `the step ${name} refuses an unclear answer`);
      assert.match(run.stderr, new RegExp(READ_FIX), `the step ${name} names the fix`);
    }
    assert.equal(await pushCount(world), 0);
  });
});

test("the release job has two messages that ask for a rerun, both failed reads; a scan mismatch asks for no rerun and says to release a new tag", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const messages = job.split("\n").filter((line) => /rerun/i.test(line));
  assert.equal(messages.length, 2, `the release job asks for a rerun in: ${messages.join("\n")}`);
  const mismatch = stepOf(job, SCAN_CHECK);
  assert.ok(
    mismatch.includes(`${MISMATCH_FIX}" >&2`),
    "the scan mismatch says to release a new tag, and asks for no rerun",
  );
  for (const name of [RELEASE_CHECK, REGISTRY_CHECK]) {
    assert.ok(
      stepOf(job, name).includes(`${READ_FIX}." >&2`),
      `the failed read of the step ${name} reruns the failed jobs`,
    );
  }
});

test("the release job never tells a reader to rerun the workflow", async () => {
  assert.doesNotMatch(jobText(await releaseWorkflow(), JOB), /rerun the workflow/i);
});

test("a second run after a stop that came after the push finishes the release, and pushes nothing again", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const world = await rerunWorld();
  try {
    const first = runSteps(
      job,
      [RELEASE_CHECK, REGISTRY_CHECK, SCAN_CHECK, PUSH],
      world,
    );
    assert.equal(first.status, 0, first.stderr);
    const second = runSteps(
      job,
      [RELEASE_CHECK, REGISTRY_CHECK, SCAN_CHECK, PUSH, LOCK_WRITE],
      world,
    );
    assert.equal(second.status, 0, second.stderr);
    assert.equal(await pushCount(world), 1);
    const lock = JSON.parse(
      await readFile(join(world.base, "secrets-api-image.lock.json"), "utf8"),
    );
    assert.equal(lock.entries["secrets-api"].digest, world.digest);
  } finally {
    await rm(world.base, { recursive: true, force: true });
  }
});

test("the push refuses a digest that differs from the scanned file, and names a new tag as the fix", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(stepOf(job, PUSH), /Release a new tag to ship a new image/);
  assert.doesNotMatch(stepOf(job, PUSH), /rerun the workflow/);
  await withWorld(async (world) => {
    await writeFile(join(world.registry, "push-records-other-digest"), "");
    const run = runSteps(job, [PUSH], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(run.stderr, /Release a new tag to ship a new image/);
    assert.equal(await linesIn(join(world.scan, "pushed.ndjson")), 0);
  });
});
