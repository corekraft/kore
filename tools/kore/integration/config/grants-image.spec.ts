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

const build = "apps/grants/build.gradle.kts";
const template = "templates/kotlin-bff/build.gradle.kts";
const dockerfile = "apps/grants/Dockerfile";
const CURRENT_BASE =
  "ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49";

function graalvmBaseOf(script: string): string | undefined {
  return /val graalvmBase =\s*"([^"]+)"/.exec(script)?.[1];
}

test("the Grants image is built by the Jib plugin version the Kotlin BFF template pins", async () => {
  const script = await read(build);
  assert.match(
    script,
    /id\("com\.google\.cloud\.tools\.jib"\) version "3\.5\.4"/,
    "apps/grants/build.gradle.kts must apply com.google.cloud.tools.jib at 3.5.4",
  );
});

test("the Grants image starts from the GraalVM base that the Kotlin BFF template pins by tag and digest", async () => {
  const base = graalvmBaseOf(await read(build));
  assert.ok(
    base,
    "apps/grants/build.gradle.kts must set val graalvmBase to an image reference",
  );
  assert.equal(base, graalvmBaseOf(await read(template)));
  assert.equal(base, CURRENT_BASE);
  assert.match(base, /@sha256:[0-9a-f]{64}$/);
  assert.match(await read(build), /image = graalvmBase/);
});

test("the Grants Gradle build uses Spring Boot 4.1.4 for the plugin, the starters and the test starter", async () => {
  const script = await read(build);
  assert.match(script, /id\("org\.springframework\.boot"\) version "4\.1\.4"/);
  assert.match(script, /spring-boot-starter-jdbc:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-test:4\.1\.4"/);
  assert.match(script, /spring-boot-opentelemetry", version = "4\.1\.4"/);
  assert.doesNotMatch(script, /4\.1\.2/);
});

test("the Grants Dockerfile starts both of its stages from the current GraalVM base", async () => {
  const froms = (await read(dockerfile))
    .split("\n")
    .filter((line) => line.startsWith("FROM "));
  assert.equal(froms.length, 2);
  for (const from of froms) {
    assert.ok(
      from.startsWith(`FROM ${CURRENT_BASE} `) ||
        from === `FROM ${CURRENT_BASE}`,
      from,
    );
  }
});

test("the Grants image runs unprivileged as user 65532 with the template's fixed file times", async () => {
  const script = await read(build);
  assert.match(script, /user = "65532"/);
  assert.match(script, /filesModificationTime = "1970-01-01T00:00:01Z"/);
});

test("the Grants image starts the Grants main class", async () => {
  const script = await read(build);
  assert.match(
    script,
    /container \{[\s\S]*?mainClass = "dev\.kore\.grants\.ApplicationKt"/,
    "the jib container block must name dev.kore.grants.ApplicationKt as its main class",
  );
});

test("the Grants Jib image adds no agent or AOT layer", async () => {
  const script = await read(build);
  assert.doesNotMatch(script, /javaagent|AOTCache|extraDirectories/);
});

test("the build-grants-image task writes the image as a tar under the pinned Gradle and Java and never pushes", async () => {
  const mise = await read(".mise.toml");
  const task = /\[tasks\.build-grants-image\]\n([\s\S]*?)(?=\n\[|$)/.exec(
    mise,
  )?.[1];
  assert.ok(
    task,
    "'.mise.toml' must define the task build-grants-image, so 'mise run build-grants-image' works",
  );
  assert.match(
    task,
    /run = "mise exec java@temurin-25\.0\.2\+10\.0\.LTS gradle@9\.9\.1 -- gradle --no-daemon -p apps\/grants jibBuildTar"/,
  );
  assert.doesNotMatch(task, /jibPush|jibDockerBuild|docker push/);
});

test("no task, workflow or chart pushes the Grants image or deploys it", async () => {
  const mise = await read(".mise.toml");
  assert.doesNotMatch(mise, /jibPush|jib-push|docker push/);
  const workflowDir = join(await findRoot(), ".github/workflows");
  for (const file of await readdir(workflowDir)) {
    const text = await read(join(".github/workflows", file));
    assert.doesNotMatch(
      text,
      /build-grants-image|jibPush|jib-push/,
      `.github/workflows/${file} must not run or push the Grants image`,
    );
  }
  assert.equal(
    await exists("apps/grants/images.json"),
    false,
    "apps/grants/images.json would make app-images build the image; the image stays dark",
  );
});
