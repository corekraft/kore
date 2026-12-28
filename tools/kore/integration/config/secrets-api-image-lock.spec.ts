import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  ATTACH,
  ATTACH_JOB,
  JOB,
  PUSH,
  jobText,
  permissionsOf,
  releaseWorkflow,
  runSteps,
  stepOf,
  uploadCount,
  withWorld,
} from "./secrets-api-image-support.js";

test("the image steps push each scanned file with crane, never the copy in the Docker daemon", async () => {
  const push = stepOf(jobText(await releaseWorkflow(), JOB), PUSH);
  assert.match(push, /mise exec -- crane push "\$file" "\$ref:\$TAG"/);
  assert.doesNotMatch(push, /docker push/);
});

test("the image steps sign each digest and verify each signature against the release identity", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(job, /mise exec -- cosign sign --yes "\$\{image\}@\$\{digest\}"/);
  assert.match(
    job,
    /cosign verify \\\n\s+--certificate-identity "\$IDENTITY" \\\n\s+--certificate-oidc-issuer "\$ISSUER" \\\n\s+"\$\{image\}@\$\{digest\}"/,
  );
});

test("the image steps write the lock with one entry for each image of the list, named by the image, with its digest and the release signer", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(
    job,
    /map\(\{key: \.name, value: \{image: \.image, digest: \.digest, signer: \$signer\}\}\)/,
  );
  assert.match(job, /> secrets-api-image\.lock\.json/);
});

test("the image steps verify every lock entry before they upload the lock", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const verify = job.indexOf(
    "jq -r '.entries[] | \"\\(.image)@\\(.digest)\"' secrets-api-image.lock.json",
  );
  const upload = job.indexOf("name: secrets-api-image.lock.json");
  assert.ok(verify >= 0, "the release job reads each lock entry");
  assert.ok(upload > verify, "the upload comes after the verification");
});

test("the release job holds the packages and identity rights that its image steps use, and installs cosign and crane to run them", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const permissions = permissionsOf(job);
  assert.match(permissions, /^ {6}packages: write$/m);
  assert.match(permissions, /^ {6}id-token: write$/m);
  assert.match(job, /install_args: cosign crane$/m);
});

test("the attach job puts the secrets API lock on the tagged release, and refuses a release that holds a different lock", async () => {
  const attach = jobText(await releaseWorkflow(), ATTACH_JOB);
  assert.match(attach, /^    needs: release$/m);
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

test("no row exists before the first publish gives a digest", async () => {
  assert.doesNotMatch(
    await readFile(join(await findRoot(), "infra/catalog/images.lock.json"), "utf8"),
    /secrets-api/,
  );
});

test("the image steps name their images under the kore namespace, as the canary prober image is named", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(job, /^      IMAGE_NAMESPACE: ghcr\.io\/corekraft\/kore$/m);
  assert.match(job, /ref="\$IMAGE_NAMESPACE\/\$name"/);
});
