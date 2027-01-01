import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "./index.js";

const providerFolder = "apps/credential-provider";
const grantsFolder = "apps/grants";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(join(await findRoot(), path));
    return true;
  } catch {
    return false;
  }
}

function linesStartingWith(text: string, prefix: string): string[] {
  return text.split("\n").filter((line) => line.startsWith(prefix));
}

test("the provider image starts from the same GraalVM base digest as the Grants image", async () => {
  const provider = await read(`${providerFolder}/Dockerfile`);
  const grants = await read(`${grantsFolder}/Dockerfile`);
  assert.deepEqual(
    linesStartingWith(provider, "FROM "),
    linesStartingWith(grants, "FROM "),
  );
  assert.match(
    provider,
    /^FROM ghcr\.io\/graalvm\/jdk-community:25i6-25\.0\.5\.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49 AS build$/m,
  );
});

test("the provider image builds with the Gradle release and checksum that the Grants image pins", async () => {
  const provider = await read(`${providerFolder}/Dockerfile`);
  const grants = await read(`${grantsFolder}/Dockerfile`);
  for (const pin of ["ARG GRADLE_VERSION=", "ARG GRADLE_SHA256="]) {
    const expected = linesStartingWith(grants, pin);
    assert.equal(
      expected.length,
      1,
      `the Grants image sets ${pin.slice(4)} once`,
    );
    assert.deepEqual(linesStartingWith(provider, pin), expected);
  }
});

test("the provider image runs as user 65532 and starts the provider main class", async () => {
  const provider = await read(`${providerFolder}/Dockerfile`);
  assert.match(provider, /^USER 65532:65532$/m);
  assert.match(
    provider,
    /^CMD \["java", "-cp", "\/app\/libs\/\*", "dev\.kore\.credentialprovider\.MainKt"\]$/m,
  );
});

test("the provider image's class path holds the provider jar and every runtime library", async () => {
  const provider = await read(`${providerFolder}/Dockerfile`);
  const script = await read(`${providerFolder}/build.gradle.kts`);
  assert.match(provider, /^RUN gradle --no-daemon jar copyRuntimeLibs$/m);
  assert.match(
    provider,
    /^COPY --from=build \/src\/build\/libs\/ \/app\/libs\/$/m,
  );
  assert.match(
    provider,
    /^COPY --from=build \/src\/build\/runtime-libs\/ \/app\/libs\/$/m,
  );
  assert.match(
    script,
    /val copyRuntimeLibs by tasks\.registering\(Copy::class\)/,
  );
});

test("the provider has no images.json, so the app image pipeline builds and publishes nothing", async () => {
  assert.equal(
    await exists(`${providerFolder}/images.json`),
    false,
    "apps/credential-provider/images.json would make app-images build the image; the image stays off every publish list",
  );
});

test("no image publish workflow takes the provider's images folder", async () => {
  const workflowDir = join(await findRoot(), ".github/workflows");
  for (const file of await readdir(workflowDir)) {
    const text = await read(join(".github/workflows", file));
    assert.doesNotMatch(
      text,
      /images-folder:\s*apps\/credential-provider/,
      `.github/workflows/${file} must not build the provider's images folder`,
    );
  }
});

test("no release list names the provider chart or its folder", async () => {
  const packaging = await read(".github/scripts/package-platform-charts.sh");
  const components = await read("infra/catalog/components.yaml");
  const releaseConfig = await read("release-please-config.json");
  assert.doesNotMatch(packaging, /credential-provider/);
  assert.doesNotMatch(components, /apps\/credential-provider/);
  assert.doesNotMatch(releaseConfig, /credential-provider/);
});
