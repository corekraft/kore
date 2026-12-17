import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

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

const build = "apps/flag-service/build.gradle.kts";
const template = "templates/kotlin-bff/build.gradle.kts";

function graalvmBaseOf(script: string): string | undefined {
  return /val graalvmBase =\s*"([^"]+)"/.exec(script)?.[1];
}

test("the flag service image is built by the Jib plugin version the Kotlin BFF template pins", async () => {
  const script = await read(build);
  assert.match(
    script,
    /id\("com\.google\.cloud\.tools\.jib"\) version "3\.5\.4"/,
    "apps/flag-service/build.gradle.kts must apply com.google.cloud.tools.jib at 3.5.4",
  );
});

test("the flag service image starts from the GraalVM base that the Kotlin BFF template pins by tag and digest", async () => {
  const base = graalvmBaseOf(await read(build));
  assert.ok(
    base,
    "apps/flag-service/build.gradle.kts must set val graalvmBase to an image reference",
  );
  assert.equal(base, graalvmBaseOf(await read(template)));
  assert.match(base, /@sha256:[0-9a-f]{64}$/);
  assert.match(await read(build), /image = graalvmBase/);
});

test("the flag service image runs unprivileged as user 65532 with the template's fixed file times", async () => {
  const script = await read(build);
  assert.match(script, /user = "65532"/);
  assert.match(script, /filesModificationTime = "1970-01-01T00:00:01Z"/);
});

test("the flag service image starts the flag service main class", async () => {
  const script = await read(build);
  assert.match(
    script,
    /container \{[\s\S]*?mainClass = "dev\.kore\.flags\.ApplicationKt"/,
    "the jib container block must name dev.kore.flags.ApplicationKt as its main class",
  );
});

test("the flag service image has no Dockerfile and no agent or AOT layer, so Jib alone builds it", async () => {
  assert.equal(await exists("apps/flag-service/Dockerfile"), false);
  const script = await read(build);
  assert.doesNotMatch(script, /javaagent|AOTCache|extraDirectories/);
});

test("the build-flag-service-image task writes the image as a tar under the pinned Gradle and Java and never pushes", async () => {
  const mise = await read(".mise.toml");
  const task = /\[tasks\.build-flag-service-image\]\n([\s\S]*?)(?=\n\[|$)/.exec(
    mise,
  )?.[1];
  assert.ok(
    task,
    "'.mise.toml' must define the task build-flag-service-image, so 'mise run build-flag-service-image' works",
  );
  assert.match(
    task,
    /run = "mise exec java@temurin-25\.0\.2\+10\.0\.LTS gradle@9\.9\.1 -- gradle --no-daemon -p apps\/flag-service jibBuildTar"/,
  );
  assert.doesNotMatch(task, /jibPush|jibDockerBuild|docker push/);
});

test("no task, workflow or chart pushes the flag service image or deploys it", async () => {
  const mise = await read(".mise.toml");
  assert.doesNotMatch(mise, /jibPush|jib-push|docker push/);
  const workflowDir = join(await findRoot(), ".github/workflows");
  for (const file of await readdir(workflowDir)) {
    const text = await read(join(".github/workflows", file));
    assert.doesNotMatch(
      text,
      /build-flag-service-image|jibPush|jib-push/,
      `.github/workflows/${file} must not run or push the flag service image`,
    );
  }
  assert.equal(
    await exists("apps/flag-service/images.json"),
    false,
    "apps/flag-service/images.json would make app-images build the image; the image stays dark",
  );
});

test("the flag service README says how to build the image with the mise task", async () => {
  assert.match(
    await read("apps/flag-service/README.md"),
    /mise run build-flag-service-image/,
  );
});
