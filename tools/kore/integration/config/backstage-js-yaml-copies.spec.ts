import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

type LockPackages = Record<string, { version?: string }>;

const READ_YAML_FILE_JS_YAML =
  "node_modules/read-yaml-file/node_modules/js-yaml";

function atLeast(version: string, floor: string): boolean {
  const current = version.split(".").map((part) => Number(part));
  const minimum = floor.split(".").map((part) => Number(part));
  for (let index = 0; index < 3; index += 1) {
    const currentPart = current[index] ?? 0;
    const minimumPart = minimum[index] ?? 0;
    if (currentPart !== minimumPart) {
      return currentPart > minimumPart;
    }
  }
  return true;
}

function jsYamlFloorFailures(packages: LockPackages): string[] {
  const failures: string[] = [];
  for (const [path, entry] of Object.entries(packages)) {
    if (
      path !== "node_modules/js-yaml" &&
      !path.endsWith("/node_modules/js-yaml")
    ) {
      continue;
    }
    const floor = path === READ_YAML_FILE_JS_YAML ? "3.15.3" : "4.3.3";
    const version = entry.version;
    if (version === undefined || !atLeast(version, floor)) {
      failures.push(
        `${path} is ${version ?? "unversioned"}; raise it to at least ${floor}`,
      );
    }
  }
  return failures;
}

async function lockPackages(): Promise<LockPackages> {
  const text = await readFile(
    join(await findRoot(), "images/backstage/package-lock.json"),
    "utf8",
  );
  const lock = JSON.parse(text) as { packages?: LockPackages };
  assert.ok(lock.packages, "the Backstage package lock has a packages object");
  return lock.packages;
}

test("the portal image lock keeps the read-yaml-file js-yaml copy at or past 3.15.3 and every other js-yaml copy at or past 4.3.3", async () => {
  const packages = await lockPackages();
  assert.ok(
    packages[READ_YAML_FILE_JS_YAML],
    "the Backstage package lock has the read-yaml-file js-yaml copy",
  );
  assert.ok(
    packages["node_modules/js-yaml"],
    "the Backstage package lock has the top-level js-yaml copy",
  );
  assert.deepEqual(jsYamlFloorFailures(packages), []);
});

test("refuses a nested js-yaml copy below 4.3.3", () => {
  assert.deepEqual(
    jsYamlFloorFailures({
      "node_modules/x/node_modules/js-yaml": { version: "4.3.2" },
    }),
    [
      "node_modules/x/node_modules/js-yaml is 4.3.2; raise it to at least 4.3.3",
    ],
  );
});

test("takes a nested js-yaml copy at 4.3.3", () => {
  assert.deepEqual(
    jsYamlFloorFailures({
      "node_modules/x/node_modules/js-yaml": { version: "4.3.3" },
    }),
    [],
  );
});

test("judges a deeper read-yaml-file js-yaml copy by its own path and not by the top-level path", () => {
  const path = "node_modules/x/node_modules/read-yaml-file/node_modules/js-yaml";
  assert.deepEqual(jsYamlFloorFailures({ [path]: { version: "3.15.3" } }), [
    `${path} is 3.15.3; raise it to at least 4.3.3`,
  ]);
  assert.deepEqual(jsYamlFloorFailures({ [path]: { version: "4.3.3" } }), []);
});
