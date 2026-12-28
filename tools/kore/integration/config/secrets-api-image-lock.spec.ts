import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const JOB = "secrets-api-image";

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

function permissionsOf(job: string): string {
  return /\n {4}permissions:\n(?: {6}.*\n)+/.exec(job)?.[0] ?? "";
}

function stepOf(job: string, name: string): string {
  return (
    job
      .split(/\n(?= {6}- )/)
      .find((step) => step.startsWith(`      - name: ${name}\n`)) ?? ""
  );
}

function listedImages(job: string): string[] {
  const list = /\n {6}IMAGES: \|\n((?: {8}.*\n)+)/.exec(job)?.[1] ?? "";
  return [...list.matchAll(/"name": "([^"]+)"/g)].map((match) => match[1] ?? "");
}

test("the image job's list holds only secrets-api, and its entry gives the build context and the Dockerfile", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.deepEqual(listedImages(job), ["secrets-api"]);
  assert.match(
    job,
    /\{"name": "secrets-api", "context": ".", "dockerfile": "apps\/secrets-api\/Dockerfile"\}/,
  );
});

test("the list check reads a second entry that a copy of the job adds", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const copy = job.replace(
    `"dockerfile": "apps/secrets-api/Dockerfile"}`,
    `"dockerfile": "apps/secrets-api/Dockerfile"},\n          {"name": "grants", "context": "apps/grants", "dockerfile": "apps/grants/Dockerfile"}`,
  );
  assert.deepEqual(listedImages(copy), ["secrets-api", "grants"]);
});

test("the image job builds each image from its own context and Dockerfile, and saves it to the file that it scans", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(job, /--file "\$dockerfile" \\\n/);
  assert.match(
    job,
    /--output "type=docker,dest=\$SCAN_DIR\/\$name\.tar" \\\n\s+"\$context"\n/,
  );
});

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
  const attach = jobText(await releaseWorkflow(), "attach-secrets-api-lock");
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
