import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { classifyMigrationFile } from "../../src/delivery/index.js";
import { findRoot, sessionCookieViolations } from "../../src/config/index.js";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

const build = "templates/kotlin-bff/build.gradle.kts";

test("the Kotlin BFF template pins its Gradle plugins to exact versions", async () => {
  const script = await read(build);
  assert.match(
    script,
    /id\("org\.jetbrains\.kotlin\.jvm"\) version "2\.4\.21"/,
  );
  assert.match(script, /id\("org\.springframework\.boot"\) version "4\.1\.4"/);
  assert.match(
    script,
    /id\("com\.google\.cloud\.tools\.jib"\) version "3\.5\.4"/,
  );
  assert.doesNotMatch(script, /version "[^"]*[+[(]|latest/);
});

test("the Kotlin BFF template pins the Jackson 2 core, databind and jsr310 artifacts to 2.22.3 in constraints, since its runtime class path holds them", async () => {
  const script = await read(build);
  assert.match(
    script,
    /constraints \{\s*implementation\("com\.fasterxml\.jackson\.core:jackson-core:2\.22\.3"\)\s*implementation\("com\.fasterxml\.jackson\.core:jackson-databind:2\.22\.3"\)\s*implementation\("com\.fasterxml\.jackson\.datatype:jackson-datatype-jsr310:2\.22\.3"\)\s*\}/,
  );
});

test("the Kotlin BFF template pins every Spring Boot artifact to 4.1.4, with none left on 4.1.2", async () => {
  const script = await read(build);
  assert.match(script, /spring-boot-starter-test:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-security:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-oauth2-client:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-jdbc:4\.1\.4"/);
  assert.match(script, /spring-boot-starter-session-jdbc:4\.1\.4"/);
  assert.doesNotMatch(script, /4\.1\.2/);
});

test("the Kotlin BFF template pins the OpenFeature SDK and the OFREP provider to exact versions in strictly constraints", async () => {
  const script = await read(build);
  assert.match(
    script,
    /implementation\("dev\.openfeature:sdk"\)\s*\{\s*version\s*\{\s*strictly\("1\.23\.0"\)\s*\}\s*\}/,
  );
  assert.match(
    script,
    /implementation\("dev\.openfeature\.contrib\.providers:ofrep"\)\s*\{\s*version\s*\{\s*strictly\("0\.0\.2"\)\s*\}\s*\}/,
  );
});

test("Jib builds the BFF on the x86-64-v2 GraalVM JDK base (25.0.5.1 on OL9) pinned by tag and digest", async () => {
  const script = await read(build);
  assert.match(
    script,
    /val graalvmBase =\s*"ghcr\.io\/graalvm\/jdk-community:25i6-25\.0\.5\.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49"/,
  );
  assert.doesNotMatch(
    script,
    /a3bdba6a313cddc89f7e1b2649140e898c68ba356994a9c317b96b01bcb9f982/,
  );
  assert.match(script, /image = graalvmBase/);
});

test("the OpenTelemetry Java agent is pinned by exact version and checksum and verified before use", async () => {
  const script = await read(build);
  assert.match(script, /val otelAgentVersion = "2\.33\.1"/);
  assert.match(
    script,
    /val otelAgentSha256 =\s*"e43a270df53c6f423e0ab157be9c27ccc01d5dc3232e162fe54777573db2f149"/,
  );
  assert.match(script, /opentelemetry-javaagent\.jar/);
  assert.match(script, /SHA-256/);
});

test("the container always starts the JVM with the agent and the build-time AOT cache", async () => {
  const script = await read(build);
  assert.match(script, /-javaagent:\/app\/otel\/opentelemetry-javaagent\.jar/);
  assert.match(script, /-XX:AOTCache=\/app\/aot\/app\.aot/);
  assert.doesNotMatch(
    script,
    /nativeCompile|native-image|org\.graalvm\.buildtools/,
  );
});

test("the AOT cache comes from a training run with the same agent that stops after the Spring context refreshes and holds no secret", async () => {
  const script = await read(build);
  assert.match(script, /-XX:AOTCacheOutput=/);
  assert.match(
    script,
    /"-Dotel\.javaagent\.enabled=false",\s*"-XX:AOTCacheOutput=/,
  );
  assert.match(script, /-Dspring\.context\.exit=onRefresh/);
  assert.match(script, /extraDirectories/);
  assert.doesNotMatch(script, /password|secret|token/i);
});

test("the template image is published publicly and runs unprivileged", async () => {
  const script = await read(build);
  assert.match(
    script,
    /"org\.opencontainers\.image\.source" to "https:\/\/github\.com\/corekraft\/kore"/,
  );
  assert.match(script, /user = "65532"/);
});

test("the template has a Spring Boot entry point and a named project", async () => {
  assert.match(
    await read(
      "templates/kotlin-bff/src/main/kotlin/dev/kore/bff/Application.kt",
    ),
    /@SpringBootApplication/,
  );
  assert.match(
    await read("templates/kotlin-bff/settings.gradle.kts"),
    /rootProject\.name = "kotlin-bff"/,
  );
});

test("the release job builds, signs and verifies the Kotlin BFF template image with Jib by digest", async () => {
  const workflow = await read(".github/workflows/release.yaml");
  assert.match(
    workflow,
    /BFF_TEMPLATE_IMAGE: ghcr\.io\/corekraft\/kore\/templates\/kotlin-bff/,
  );
  assert.match(workflow, /jib --image="\$BFF_TEMPLATE_IMAGE:\$TAG"/);
  assert.match(
    workflow,
    /cosign sign --yes "\$\{BFF_TEMPLATE_IMAGE\}@\$\{BFF_TEMPLATE_DIGEST\}"/,
  );
  assert.match(
    workflow,
    /cosign verify[^\n]*\\\n[^\n]*certificate-identity "\$IDENTITY"[\s\S]*?\$\{BFF_TEMPLATE_IMAGE\}@/,
  );
});

test("the release job also signs the Kotlin BFF template image in the legacy .sig form, keyless under the same identity, since policy-controller reads only that form (issue 1884)", async () => {
  const workflow = await read(".github/workflows/release.yaml");
  assert.match(
    workflow,
    /cosign sign --yes --new-bundle-format=false --use-signing-config=false "\$\{BFF_TEMPLATE_IMAGE\}@\$\{BFF_TEMPLATE_DIGEST\}"/,
  );
});

test("the build refuses and deletes an agent jar whose checksum differs from the pin", async () => {
  const script = await read(build);
  assert.match(
    script,
    /check\(actual == otelAgentSha256\) \{\s*target\.delete\(\)/,
  );
});

test("the training run can write the cache and the build proves the runtime accepts it or fails", async () => {
  const script = await read(build);
  assert.match(script, /setPosixFilePermissions|rwxrwxrwx/);
  assert.match(script, /-XX:AOTMode=on/);
  assert.match(script, /val aotVerify by tasks\.registering\(Exec::class\)/);
  assert.match(script, /dependsOn\(aotVerify\)/);
});

test("the class path holds jars only, because the JDK cannot dump an AOT cache from a class path directory", async () => {
  const script = await read(build);
  assert.match(script, /listOf\("\/app\/app\.jar"\)/);
  assert.match(script, /"\/app\/libs\/\$\{it\.name\}" ?\}\.sorted\(\)/);
  assert.doesNotMatch(script, /libs\/\*/);
  assert.doesNotMatch(script, /\/app\/classes|\/app\/resources/);
  assert.doesNotMatch(script, /resourcesDir|classesDirs/);
  assert.match(script, /archiveFileName = "app\.jar"/);
  assert.match(script, /from\(tasks\.jar\)/);
  assert.match(script, /it\.file\("app\/app\.jar"\)/);
  assert.match(script, /entrypoint = /);
  assert.match(script, /"-cp", classPath/);
});

test("training and image class path files carry the same modification time", async () => {
  const script = await read(build);
  assert.match(script, /val imageFileTime = "1970-01-01T00:00:01Z"/);
  assert.match(script, /filesModificationTime = imageFileTime/);
  assert.match(script, /setLastModified\(/);
});

test("the release job writes the image lock before the template steps so a template failure cannot leave a signed reference without one", async () => {
  const workflow = await read(".github/workflows/release.yaml");
  const lock = workflow.indexOf("- name: Write the image lock");
  const upload = workflow.indexOf("name: images.lock.json");
  for (const step of [
    "Build, push, sign and verify the static frontend template image",
    "Build, push, sign and verify the Kotlin BFF template image",
  ]) {
    const at = workflow.indexOf(`- name: ${step}`);
    assert.ok(at > upload, step);
    assert.ok(lock < at, step);
  }
});

test("the release job runs Gradle on a checked JDK 21", async () => {
  const workflow = await read(".github/workflows/release.yaml");
  assert.match(workflow, /JAVA_HOME="\$JAVA_HOME_21_X64"/);
  assert.match(workflow, /java -version 2>&1 \| grep -q '"21\\\./);
});

test("the compatibility table records each Kotlin BFF template pin with full digests and how they were resolved", async () => {
  const table = await read("infra/catalog/compatibility.md");
  for (const pin of [
    "GraalVM JDK base image",
    "OpenTelemetry Java agent",
    "Jib Gradle plugin",
    "Kotlin Gradle plugin",
    "Spring Boot Gradle plugin",
    "Gradle JDK (release job)",
  ]) {
    assert.ok(table.includes(`| ${pin}`), pin);
  }
  assert.ok(
    table.includes(
      "sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49",
    ),
  );
  assert.ok(
    table.includes(
      "e43a270df53c6f423e0ab157be9c27ccc01d5dc3232e162fe54777573db2f149",
    ),
  );
  assert.match(
    table,
    /crane digest ghcr\.io\/graalvm\/jdk-community:25i6-25\.0\.5\.1-ol9/,
  );
  assert.match(table, /checksums\.txt/);
});

test("every session cookie the Kotlin BFF template sets is host-only, HttpOnly, Secure and SameSite", async () => {
  assert.deepEqual(
    sessionCookieViolations(
      await read("templates/kotlin-bff/src/main/resources/application.yaml"),
    ),
    [],
  );
});

test("nothing deploys the Kotlin BFF template yet", async () => {
  assert.doesNotMatch(
    await read("infra/catalog/approved-images.yaml"),
    /kotlin-bff/,
  );
  assert.doesNotMatch(await read("infra/catalog/seeds.yaml"), /kotlin-bff/);
  assert.doesNotMatch(
    await read("infra/catalog/images.lock.json"),
    /kotlin-bff/,
  );
});

test("the Kotlin BFF template runs Flyway through a migrate command, with exact pins, and never as a Spring Boot module", async () => {
  const script = await read(build);
  assert.match(
    script,
    /implementation\("org\.flywaydb:flyway-core:12\.4\.0"\)/,
  );
  assert.match(
    script,
    /implementation\("org\.flywaydb:flyway-database-postgresql:12\.4\.0"\)/,
  );
  assert.doesNotMatch(script, /spring-boot-starter-flyway|spring-boot-flyway/);
  assert.match(script, /register<JavaExec>\("migrate"\)/);
  assert.match(script, /"dev\.kore\.bff\.migration\.MigrateKt"/);
});

test("the Kotlin BFF template keeps its migrations in its own resources, so the build copies nothing from outside the template", async () => {
  const script = await read(build);
  assert.doesNotMatch(script, /\.\.\/migrations/);
  assert.doesNotMatch(script, /processResources/);
});

test("the first Kotlin BFF template migration has no SET line, no comment and no index", async () => {
  const sql = await read(
    "templates/kotlin-bff/src/main/resources/db/migration/V1__create_session_tables.sql",
  );
  assert.doesNotMatch(sql, /^\s*SET\s/im);
  assert.doesNotMatch(sql, /--|\/\*/);
  assert.doesNotMatch(sql, /CREATE\s+(UNIQUE\s+)?INDEX/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS SPRING_SESSION \(/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS SPRING_SESSION_ATTRIBUTES \(/);
});

test("kore's migration classifier classes the first Kotlin BFF template migration as expand", async () => {
  const path =
    "templates/kotlin-bff/src/main/resources/db/migration/V1__create_session_tables.sql";
  const sql = await read(path);
  assert.deepEqual(classifyMigrationFile(path, sql), {
    path,
    class: "expand",
  });
});

test("the second Kotlin BFF template migration creates the two session indexes concurrently, and kore's classifier calls it expand", async () => {
  const path =
    "templates/kotlin-bff/src/main/resources/db/migration/V2__add_session_indexes.sql";
  const sql = await read(path);
  assert.deepEqual(sql.trim().split("\n"), [
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS SPRING_SESSION_IX2 ON SPRING_SESSION (EXPIRY_TIME);",
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS SPRING_SESSION_IX3 ON SPRING_SESSION (PRINCIPAL_NAME);",
  ]);
  assert.deepEqual(classifyMigrationFile(path, sql), {
    path,
    class: "expand",
  });
});

test("the Kotlin BFF template migrations are linted with squawk at the pinned version, and the scan task runs the lint", async () => {
  const tools = await read(".mise.toml");
  assert.match(tools, /"npm:squawk-cli" = "2\.75\.0"/);
  assert.match(tools, /\[tasks\.lint-kotlin-bff-migrations\]/);
  assert.match(tools, /\[tasks\.scan\][\s\S]*"lint-kotlin-bff-migrations"/);
});

test("the squawk lint reads the migrations in the template's resources folder, and the mise file no longer names the old templates/migrations folder", async () => {
  const tools = await read(".mise.toml");
  assert.match(
    tools,
    /for m in templates\/kotlin-bff\/src\/main\/resources\/db\/migration\/\*\.sql/,
  );
  assert.doesNotMatch(tools, /templates\/migrations/);
});
