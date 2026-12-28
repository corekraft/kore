import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

const build = "apps/lanes/build.gradle.kts";
const mcpBuild = "apps/lanes/mcp/build.gradle.kts";
const template = "templates/kotlin-bff/build.gradle.kts";
const CURRENT_BASE =
  "ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49";

function graalvmBaseOf(script: string): string | undefined {
  return /val graalvmBase =\s*"([^"]+)"/.exec(script)?.[1];
}

test("the lanes image is built by the Jib plugin version the Kotlin BFF template pins", async () => {
  assert.match(
    await read(build),
    /id\("com\.google\.cloud\.tools\.jib"\) version "3\.5\.4"/,
    "apps/lanes/build.gradle.kts must apply com.google.cloud.tools.jib at 3.5.4",
  );
});

test("the lanes image starts from the current GraalVM base that the Kotlin BFF template pins by tag and digest", async () => {
  const base = graalvmBaseOf(await read(build));
  assert.ok(
    base,
    "apps/lanes/build.gradle.kts must set val graalvmBase to an image reference",
  );
  assert.equal(base, graalvmBaseOf(await read(template)));
  assert.equal(base, CURRENT_BASE);
  assert.match(await read(build), /image = graalvmBase/);
});

test("the lanes Gradle build and its mcp subproject use Spring Boot 4.1.4 with none left on 4.1.2", async () => {
  const script = await read(build);
  assert.match(script, /id\("org\.springframework\.boot"\) version "4\.1\.4"/);
  assert.match(script, /spring-boot-starter-security:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-oauth2-client:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-jdbc:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-session-jdbc:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-test:4\.1\.4"/);
  assert.doesNotMatch(script, /4\.1\.2/);
  const mcp = await read(mcpBuild);
  assert.match(mcp, /spring-boot-dependencies:4\.1\.4"/);
  assert.doesNotMatch(mcp, /4\.1\.2/);
});

test("the lanes build pins the Jackson 2 core, databind and jsr310 artifacts to 2.22.3 in constraints, since its runtime class path holds them", async () => {
  assert.match(
    await read(build),
    /constraints \{\s*implementation\("com\.fasterxml\.jackson\.core:jackson-core:2\.22\.3"\)\s*implementation\("com\.fasterxml\.jackson\.core:jackson-databind:2\.22\.3"\)\s*implementation\("com\.fasterxml\.jackson\.datatype:jackson-datatype-jsr310:2\.22\.3"\)\s*\}/,
  );
});

test("the lanes image runs unprivileged as user 65532 with the template's fixed file times", async () => {
  const script = await read(build);
  assert.match(script, /user = "65532"/);
  assert.match(script, /filesModificationTime = imageFileTime/);
  assert.match(script, /val imageFileTime = "1970-01-01T00:00:01Z"/);
});
