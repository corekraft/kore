import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  ATTACH,
  ATTACH_JOB,
  JOB,
  jobText,
  permissionsOf,
  releaseWorkflow,
  runSteps,
  stepOf,
  uploadCount,
  withWorld,
} from "./secrets-api-image-support.js";

function jobsNeeding(workflow: string, name: string): string[] {
  return workflow.split(/^(?= {2}[a-z][a-z-]*:\n)/m).flatMap((block) => {
    const job = /^ {2}([a-z][a-z-]*):\n/.exec(block)?.[1] ?? "";
    const needs = /^ {4}needs: (.+)$/m.exec(block)?.[1] ?? "";
    return needs.split(/[[\], ]+/).includes(name) ? [job] : [];
  });
}

test("the image job pushes each scanned file with crane, never the copy in the Docker daemon", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(job, /mise exec -- crane push "\$file" "\$ref:\$TAG"/);
  assert.doesNotMatch(job, /docker push/);
});

test("the image job signs each digest and verifies each signature against the release identity", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(job, /mise exec -- cosign sign --yes "\$\{image\}@\$\{digest\}"/);
  assert.match(
    job,
    /cosign verify \\\n\s+--certificate-identity "\$IDENTITY" \\\n\s+--certificate-oidc-issuer "\$ISSUER" \\\n\s+"\$\{image\}@\$\{digest\}"/,
  );
});

test("the image job writes the lock with one entry for each image of the list, named by the image, with its digest and the release signer", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(
    job,
    /map\(\{key: \.name, value: \{image: \.image, digest: \.digest, signer: \$signer\}\}\)/,
  );
  assert.match(job, /> secrets-api-image\.lock\.json/);
});

test("the image job verifies every lock entry before it uploads the lock", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const verify = job.indexOf(
    "jq -r '.entries[] | \"\\(.image)@\\(.digest)\"' secrets-api-image.lock.json",
  );
  const upload = job.indexOf("name: secrets-api-image.lock.json");
  assert.ok(verify >= 0, "the image job reads each lock entry");
  assert.ok(upload > verify, "the upload comes after the verification");
});

test("the image job takes the release job's condition, permissions, tag check and registry login", async () => {
  const workflow = await releaseWorkflow();
  const release = jobText(workflow, "release");
  const job = jobText(workflow, JOB);
  assert.match(release, /^    if: github\.ref_type == 'tag'$/m);
  assert.match(job, /^    if: github\.ref_type == 'tag'$/m);
  assert.notEqual(permissionsOf(release), "");
  assert.equal(permissionsOf(job), permissionsOf(release));
  for (const name of [
    "Check the tag is a release version",
    "Log in to the registry",
  ]) {
    assert.notEqual(stepOf(release, name), "", `the release job has ${name}`);
    assert.equal(stepOf(job, name), stepOf(release, name));
  }
});

test("the release job holds no secrets API step, and no job waits for the image job except its attach job", async () => {
  const release = jobText(await releaseWorkflow(), "release");
  assert.doesNotMatch(release, /secrets-api/);
  assert.doesNotMatch(release, /^    needs:/m);
});

test("the attach job puts the secrets API lock on the tagged release, and refuses a release that holds a different lock", async () => {
  const attach = jobText(await releaseWorkflow(), ATTACH_JOB);
  assert.match(attach, /needs: secrets-api-image/);
  assert.match(attach, /github\.ref_type == 'tag'/);
  assert.match(attach, /name: secrets-api-image\.lock\.json/);
  assert.match(
    attach,
    /gh release upload "\$TAG" secrets-api-image\.lock\.json/,
  );
  assert.match(attach, /cmp published\/secrets-api-image\.lock\.json/);
  assert.match(
    attach,
    /refusing to replace it: keep the published lock, and to ship a new image, release a new tag/,
  );
  await withWorld(async (world) => {
    await writeFile(join(world.release, "assets"), "secrets-api-image.lock.json\n");
    await writeFile(join(world.release, "published-lock.json"), '{"version": 0}\n');
    await writeFile(join(world.base, "secrets-api-image.lock.json"), '{"version": 1}\n');
    const run = runSteps(attach, [ATTACH], world);
    assert.notEqual(run.status, 0, run.stderr);
    assert.match(run.stderr, /refusing to replace it: keep the published lock/);
    assert.equal(await uploadCount(world), 0);
  });
});

test("the image lock of the repository does not name the secrets API image: the release writes its lock row, not the local image lock", async () => {
  assert.doesNotMatch(
    await readFile(join(await findRoot(), "infra/catalog/images.lock.json"), "utf8"),
    /secrets-api/,
  );
});

test("the image job names its images under the kore namespace, as the canary prober image is named", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(job, /^      IMAGE_NAMESPACE: ghcr\.io\/corekraft\/kore$/m);
  assert.match(job, /ref="\$IMAGE_NAMESPACE\/\$name"/);
});

test("only the attach job of the secrets API lock needs the secrets API image job", async () => {
  assert.deepEqual(jobsNeeding(await releaseWorkflow(), JOB), [
    "attach-secrets-api-lock",
  ]);
});
