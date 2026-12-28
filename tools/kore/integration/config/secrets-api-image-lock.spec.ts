import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const JOB = "secrets-api-image";
const BUILD = "build-secrets-api-image";
const RELEASE_CHECK = "Refuse a release that already holds the lock file";
const REGISTRY_CHECK =
  "Refuse a registry tag that names another digest, or gives no clear answer";
const SCAN_CHECK = "Refuse an image file that the scan did not pass";
const SCAN = "Scan the saved image files for secrets, before any upload";
const READ_FIX = "rerun the failed jobs, not all jobs";
const MISMATCH_FIX =
  "rerun all jobs; if the registry then refuses the tag, release a new tag.";
const PUSH = "Push each scanned image file with crane";
const LOCK_WRITE = "Write the image lock, with one entry for each image";
const TAG = "v1.2.3";
const NAMESPACE = "ghcr.io/corekraft/kore";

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

function steps(job: string): string[] {
  return job.split(/\n(?= {6}- )/);
}

function stepPosition(job: string, name: string): number {
  return steps(job).findIndex((step) =>
    step.startsWith(`      - name: ${name}\n`),
  );
}

function stepOf(job: string, name: string): string {
  return steps(job)[stepPosition(job, name)] ?? "";
}

function listedImages(job: string): string[] {
  const list = /\n {6}IMAGES: \|\n((?: {8}.*\n)+)/.exec(job)?.[1] ?? "";
  return [...list.matchAll(/"name": "([^"]+)"/g)].map((match) => match[1] ?? "");
}

test("the build job's list holds only secrets-api, and its entry gives the build context and the Dockerfile", async () => {
  const job = jobText(await releaseWorkflow(), BUILD);
  assert.deepEqual(listedImages(job), ["secrets-api"]);
  assert.match(
    job,
    /\{"name": "secrets-api", "context": ".", "dockerfile": "apps\/secrets-api\/Dockerfile"\}/,
  );
});

test("the list check reads a second entry that a copy of the build job adds", async () => {
  const job = jobText(await releaseWorkflow(), BUILD);
  const copy = job.replace(
    `"dockerfile": "apps/secrets-api/Dockerfile"}`,
    `"dockerfile": "apps/secrets-api/Dockerfile"},\n          {"name": "grants", "context": "apps/grants", "dockerfile": "apps/grants/Dockerfile"}`,
  );
  assert.deepEqual(listedImages(copy), ["secrets-api", "grants"]);
});

test("the build job builds each image from its own context and Dockerfile, and saves it to the file that it scans", async () => {
  const job = jobText(await releaseWorkflow(), BUILD);
  assert.match(job, /--file "\$dockerfile" \\\n/);
  assert.match(
    job,
    /--output "type=docker,dest=\$SCAN_DIR\/\$name\.tar" \\\n\s+"\$context"\n/,
  );
});

test("the build job that builds and scans holds contents read only, and no registry login", async () => {
  const build = jobText(await releaseWorkflow(), BUILD);
  assert.equal(permissionsOf(build), "\n    permissions:\n      contents: read\n");
  assert.equal(stepOf(build, "Log in to the registry"), "");
});

test("the build job creates a docker-container builder pinned by digest before its build loop, as the app images job does", async () => {
  const build = jobText(await releaseWorkflow(), BUILD);
  const loop = build.indexOf("while read -r -u 3 entry; do");
  assert.match(
    build,
    /docker buildx create --name app-images --driver docker-container \\\n\s+--driver-opt image=moby\/buildkit:v0\.35\.1@sha256:baf6138eb8c37644800c7c913fba051e840ebb9ba13eaf92d92ef9a1712d0b4c \\\n\s+--use\n/,
  );
  assert.ok(
    build.indexOf("docker buildx create") < loop,
    "the builder is created before the build loop",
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

test("the image job refuses a release that already holds the lock file, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const check = stepPosition(job, RELEASE_CHECK);
  assert.ok(check >= 0, `the image job has the step ${RELEASE_CHECK}`);
  assert.ok(check < stepPosition(job, PUSH), "the check comes before the push");
  assert.match(
    stepOf(job, RELEASE_CHECK),
    /gh release view "\$TAG" --json assets[\s\S]*grep -qx secrets-api-image\.lock\.json[\s\S]*already holds secrets-api-image\.lock\.json/,
  );
});

test("the image job refuses an unclear answer from the release, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.ok(
    stepPosition(job, RELEASE_CHECK) < stepPosition(job, PUSH),
    "the check comes before the push",
  );
  assert.match(
    stepOf(job, RELEASE_CHECK),
    /if ! listing="\$\(gh release view[\s\S]*cannot read the assets of release \$TAG/,
  );
});

test("the image job refuses a registry tag that names another digest than the scanned file, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const check = stepPosition(job, REGISTRY_CHECK);
  assert.ok(check >= 0, `the image job has the step ${REGISTRY_CHECK}`);
  assert.ok(check < stepPosition(job, PUSH), "the check comes before the push");
  assert.match(
    stepOf(job, REGISTRY_CHECK),
    /crane digest "\$ref:\$TAG"[\s\S]*crane digest --tarball "\$file"[\s\S]*Release a new tag to ship a new image/,
  );
});

test("the image job refuses an unclear answer from the registry, before it pushes", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.ok(
    stepPosition(job, REGISTRY_CHECK) < stepPosition(job, PUSH),
    "the check comes before the push",
  );
  assert.match(
    stepOf(job, REGISTRY_CHECK),
    /grep -qiE 'not found[\s\S]*could not read \$ref:\$TAG/,
  );
});

test("each refusal before the push names its fix", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  for (const name of [RELEASE_CHECK, REGISTRY_CHECK]) {
    assert.match(
      stepOf(job, name),
      new RegExp(READ_FIX),
      `the step ${name} names the fix of each refusal`,
    );
  }
});

test("the image job has three messages that ask for a rerun: a failed read reruns the failed jobs, and a scan mismatch reruns all jobs and ends at the new tag", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const messages = job.split("\n").filter((line) => /rerun/i.test(line));
  assert.equal(messages.length, 3, `the image job asks for a rerun in: ${messages.join("\n")}`);
  const mismatch = stepOf(job, SCAN_CHECK);
  assert.ok(
    mismatch.toLowerCase().includes(`${MISMATCH_FIX}" >&2`),
    "the scan mismatch reruns all jobs, and ends at: release a new tag.",
  );
  for (const name of [RELEASE_CHECK, REGISTRY_CHECK]) {
    assert.ok(
      stepOf(job, name).includes(`${READ_FIX}." >&2`),
      `the failed read of the step ${name} reruns the failed jobs`,
    );
  }
});

test("the image job never tells a reader to rerun the workflow", async () => {
  assert.doesNotMatch(jobText(await releaseWorkflow(), JOB), /rerun the workflow/i);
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

test("the scan of the secrets API images reads the accepted file of the secrets API", async () => {
  const scan = stepOf(jobText(await releaseWorkflow(), BUILD), SCAN);
  assert.match(
    scan,
    /--accepted apps\/secrets-api\/image-secret-scan-accepted\.json/,
    "the scan step passes the accepted file of the secrets API",
  );
});

const FAKE_MISE = `#!/usr/bin/env bash
if [ "$1" = exec ]; then shift; fi
if [ "$1" = -- ]; then shift; fi
exec "$@"
`;

const FAKE_GH = `#!/usr/bin/env bash
exit 0
`;

const FAKE_CRANE = `#!/usr/bin/env bash
set -euo pipefail
key() { printf '%s' "$1" | tr '/:' '__'; }
if [ "$1" = digest ] && [ "$2" = --tarball ]; then
  printf 'sha256:%s\\n' "$(sha256sum "$3" | cut -d ' ' -f 1)"
  exit 0
fi
if [ "$1" = digest ]; then
  if [ -f "$FAKE_REGISTRY/unreadable" ]; then
    echo "UNAUTHORIZED: authentication required" >&2
    exit 1
  fi
  if [ -f "$FAKE_REGISTRY/$(key "$2")" ]; then
    cat "$FAKE_REGISTRY/$(key "$2")"
    exit 0
  fi
  echo "MANIFEST_UNKNOWN: manifest unknown" >&2
  exit 1
fi
if [ "$1" = push ]; then
  printf '%s\\n' "$2" >> "$FAKE_REGISTRY/pushes.log"
  printf 'sha256:%s\\n' "$(sha256sum "$2" | cut -d ' ' -f 1)" > "$FAKE_REGISTRY/$(key "$3")"
  exit 0
fi
echo "fake crane has no command named $1" >&2
exit 2
`;

interface RerunWorld {
  base: string;
  bin: string;
  digest: string;
  registry: string;
  scan: string;
}

async function rerunWorld(): Promise<RerunWorld> {
  const tmp = join(await findRoot(), ".kore/tmp");
  await mkdir(tmp, { recursive: true });
  const base = await mkdtemp(join(tmp, "secrets-api-image-"));
  const world = {
    base,
    bin: join(base, "bin"),
    registry: join(base, "registry"),
    scan: join(base, "image-scan"),
  };
  const image = "the scanned image file\n";
  const hex = createHash("sha256").update(image).digest("hex");
  await Promise.all(
    [world.bin, world.registry, world.scan].map((dir) =>
      mkdir(dir, { recursive: true }),
    ),
  );
  await writeFile(join(world.scan, "secrets-api.tar"), image);
  await writeFile(
    join(world.scan, "images.ndjson"),
    `${JSON.stringify({ name: "secrets-api", context: ".", dockerfile: "apps/secrets-api/Dockerfile" })}\n`,
  );
  await writeFile(join(world.scan, "scanned"), `secrets-api ${hex}\n`);
  await writeFile(join(world.bin, "mise"), FAKE_MISE, { mode: 0o755 });
  await writeFile(join(world.bin, "crane"), FAKE_CRANE, { mode: 0o755 });
  await writeFile(join(world.bin, "gh"), FAKE_GH, { mode: 0o755 });
  return { ...world, digest: `sha256:${hex}` };
}

function tagKey(): string {
  return `${NAMESPACE}/secrets-api:${TAG}`.replace(/[/:]/g, "_");
}

async function pushCount(world: RerunWorld): Promise<number> {
  const log = await readFile(join(world.registry, "pushes.log"), "utf8").catch(
    () => "",
  );
  return log.split("\n").filter((line) => line !== "").length;
}

function runBody(step: string): string {
  const header = "        run: |\n";
  const start = step.indexOf(header);
  assert.ok(start >= 0, "the step has a run block");
  return step
    .slice(start + header.length)
    .split("\n")
    .map((line) => line.replace(/^ {10}/, ""))
    .join("\n");
}

function runSteps(job: string, names: string[], world: RerunWorld) {
  const script = names
    .map((name) => {
      const step = stepOf(job, name);
      assert.notEqual(step, "", `the image job has the step ${name}`);
      return runBody(step);
    })
    .join("\n");
  return spawnSync("bash", ["-c", script], {
    cwd: world.base,
    encoding: "utf8",
    env: {
      ...process.env,
      FAKE_REGISTRY: world.registry,
      IDENTITY: `https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/${TAG}`,
      IMAGE_NAMESPACE: NAMESPACE,
      PATH: `${world.bin}:${process.env.PATH ?? ""}`,
      RUNNER_TEMP: world.base,
      SCAN_DIR: world.scan,
      TAG,
    },
  });
}

function jobsNeeding(workflow: string, name: string): string[] {
  return workflow.split(/^(?= {2}[a-z][a-z-]*:\n)/m).flatMap((block) => {
    const job = /^ {2}([a-z][a-z-]*):\n/.exec(block)?.[1] ?? "";
    const needs = /^ {4}needs: (.+)$/m.exec(block)?.[1] ?? "";
    return needs.split(/[[\], ]+/).includes(name) ? [job] : [];
  });
}

test("only the attach job of the secrets API lock needs the secrets API image job", async () => {
  assert.deepEqual(jobsNeeding(await releaseWorkflow(), JOB), [
    "attach-secrets-api-lock",
  ]);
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

test("a registry tag that names another digest refuses before any push, and names a new tag as the fix", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const world = await rerunWorld();
  try {
    await writeFile(
      join(world.registry, tagKey()),
      `sha256:${"0".repeat(64)}\n`,
    );
    const run = runSteps(job, [REGISTRY_CHECK], world);
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /Release a new tag to ship a new image/);
    assert.equal(await pushCount(world), 0);
  } finally {
    await rm(world.base, { recursive: true, force: true });
  }
});

test("a registry that gives no clear answer refuses before any push, and names the fix", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  const world = await rerunWorld();
  try {
    await writeFile(join(world.registry, "unreadable"), "");
    const run = runSteps(job, [REGISTRY_CHECK], world);
    assert.notEqual(run.status, 0);
    assert.match(
      run.stderr,
      /could not read .+ from the registry, so nothing is pushed/,
    );
    assert.match(run.stderr, new RegExp(`then ${READ_FIX}`));
    assert.equal(await pushCount(world), 0);
  } finally {
    await rm(world.base, { recursive: true, force: true });
  }
});

test("the push refuses a digest that differs from the scanned file, and names a new tag as the fix", async () => {
  const job = jobText(await releaseWorkflow(), JOB);
  assert.match(stepOf(job, PUSH), /Release a new tag to ship a new image/);
  assert.doesNotMatch(stepOf(job, PUSH), /rerun the workflow/);
});
