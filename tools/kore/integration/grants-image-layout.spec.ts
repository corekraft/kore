import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../src/config/index.js";

const JIB_ONLY_ENTRY = "/app/resources";
const DOCKERFILE = "apps/grants/Dockerfile";
const BUILD_SCRIPT = "apps/grants/build.gradle.kts";
const MIGRATE_JOB = "apps/grants/charts/workload/templates/migrate.yaml";
const MIGRATE_SOURCE =
  "apps/grants/src/main/kotlin/dev/kore/grants/persistence/Migrate.kt";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

function jobCommand(job: string): { classPath: string[]; mainClass: string } {
  const match = /"-cp"\s*\n\s*-\s*"([^"]+)"\s*\n\s*-\s*"([^"]+)"/.exec(job);
  assert.ok(
    match,
    `${MIGRATE_JOB} must run the migration with -cp and a main class`,
  );
  const [, classPath = "", mainClass = ""] = match;
  return {
    classPath: classPath.split(":").map((entry) => entry.replace(/\/\*$/, "")),
    mainClass,
  };
}

function dockerfileCommand(dockerfile: string): string[] {
  const match = /^CMD (\[.*\])$/m.exec(dockerfile);
  assert.ok(match, `${DOCKERFILE} must end with a CMD in JSON form`);
  return JSON.parse(match[1] ?? "[]");
}

function copyDestinations(dockerfile: string): string[] {
  return [...dockerfile.matchAll(/^COPY --from=build \S+ (\S+)$/gm)].map(
    (match) => match[1] ?? "",
  );
}

test("the Dockerfile image copies the unpacked classes to /app/classes and the libraries to /app/libs", async () => {
  const dockerfile = await read(DOCKERFILE);

  assert.match(
    dockerfile,
    /^COPY --from=build \/src\/unpacked\/BOOT-INF\/classes \/app\/classes$/m,
  );
  assert.match(
    dockerfile,
    /^COPY --from=build \/src\/unpacked\/BOOT-INF\/lib \/app\/libs$/m,
  );
});

test("each class path entry of the migration Job is a folder the Dockerfile image fills, except /app/resources, which only the Jib image holds and Java skips when it is absent", async () => {
  const { classPath } = jobCommand(await read(MIGRATE_JOB));
  const destinations = copyDestinations(await read(DOCKERFILE));

  for (const entry of classPath) {
    if (entry === JIB_ONLY_ENTRY) {
      continue;
    }
    assert.ok(
      destinations.includes(entry),
      `the class path entry ${entry} of the migration Job must be a folder that ${DOCKERFILE} copies files to`,
    );
  }
  assert.ok(classPath.includes(JIB_ONLY_ENTRY));
});

test("the Dockerfile image runs the main class that the Jib image runs", async () => {
  const jibMainClass = /mainClass = "([^"]+)"/.exec(
    await read(BUILD_SCRIPT),
  )?.[1];
  const command = dockerfileCommand(await read(DOCKERFILE));

  assert.ok(jibMainClass, `${BUILD_SCRIPT} must set the Jib mainClass`);
  assert.equal(command[command.length - 1], jibMainClass);
});

test("the main class of the migration Job is the class that a Grants Kotlin file defines", async () => {
  const { mainClass } = jobCommand(await read(MIGRATE_JOB));
  const source = await read(MIGRATE_SOURCE);
  const packageName = /^package (\S+)$/m.exec(source)?.[1];
  const fileClass = `${packageName}.${MIGRATE_SOURCE.split("/").pop()?.replace(/\.kt$/, "")}Kt`;

  assert.match(
    source,
    /^fun main\(/m,
    `${MIGRATE_SOURCE} must define a top-level main`,
  );
  assert.equal(mainClass, fileClass);
});
