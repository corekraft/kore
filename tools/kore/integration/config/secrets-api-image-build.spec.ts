import assert from "node:assert/strict";
import { test } from "vitest";
import {
  BUILD,
  SCAN,
  jobText,
  listedImages,
  permissionsOf,
  releaseWorkflow,
  stepOf,
} from "./secrets-api-image-support.js";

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

test("the scan of the secrets API images reads the accepted file of the secrets API", async () => {
  const scan = stepOf(jobText(await releaseWorkflow(), BUILD), SCAN);
  assert.match(
    scan,
    /--accepted apps\/secrets-api\/image-secret-scan-accepted\.json/,
    "the scan step passes the accepted file of the secrets API",
  );
});
