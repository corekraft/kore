import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

type LockPackages = Record<string, { version?: string }>;

const READ_YAML_FILE_JS_YAML =
  "node_modules/read-yaml-file/node_modules/js-yaml";

const FLOORS: Record<string, (path: string) => string> = {
  "js-yaml": (path) => (path === READ_YAML_FILE_JS_YAML ? "3.15.3" : "4.3.3"),
  glob: () => "15.0.20",
};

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

function floorFailures(
  packages: LockPackages,
  packageName: string,
): string[] {
  const floorFor = FLOORS[packageName];
  assert.ok(floorFor, `the lock guard has a floor for ${packageName}`);
  const failures: string[] = [];
  const topLevel = `node_modules/${packageName}`;
  const nestedSuffix = `/node_modules/${packageName}`;

  for (const [path, entry] of Object.entries(packages)) {
    if (path !== topLevel && !path.endsWith(nestedSuffix)) {
      continue;
    }

    const floor = floorFor(path);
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

test("the portal image lock keeps each js-yaml copy at or past its floor", async () => {
  const packages = await lockPackages();

  assert.ok(
    packages[READ_YAML_FILE_JS_YAML],
    "the Backstage package lock has the read-yaml-file js-yaml copy",
  );

  assert.ok(
    packages["node_modules/js-yaml"],
    "the Backstage package lock has the top-level js-yaml copy",
  );

  assert.deepEqual(floorFailures(packages, "js-yaml"), []);
});

test("refuses a nested js-yaml copy below 4.3.3", () => {
  assert.deepEqual(
    floorFailures(
      {
        "node_modules/x/node_modules/js-yaml": { version: "4.3.2" },
      },
      "js-yaml",
    ),
    [
      "node_modules/x/node_modules/js-yaml is 4.3.2; raise it to at least 4.3.3",
    ],
  );
});

test("takes a nested js-yaml copy at 4.3.3", () => {
  assert.deepEqual(
    floorFailures(
      {
        "node_modules/x/node_modules/js-yaml": { version: "4.3.3" },
      },
      "js-yaml",
    ),
    [],
  );
});

test("judges a deeper read-yaml-file js-yaml copy by its own path and not by the top-level path", () => {
  const path = "node_modules/x/node_modules/read-yaml-file/node_modules/js-yaml";

  assert.deepEqual(
    floorFailures({ [path]: { version: "3.15.3" } }, "js-yaml"),
    [`${path} is 3.15.3; raise it to at least 4.3.3`],
  );

  assert.deepEqual(
    floorFailures({ [path]: { version: "4.3.3" } }, "js-yaml"),
    [],
  );
});

test("refuses the read-yaml-file js-yaml copy at 3.15.2 with the 3.15.3 floor", () => {
  assert.deepEqual(
    floorFailures(
      { [READ_YAML_FILE_JS_YAML]: { version: "3.15.2" } },
      "js-yaml",
    ),
    [
      `${READ_YAML_FILE_JS_YAML} is 3.15.2; raise it to at least 3.15.3`,
    ],
  );
});

test("the portal image lock keeps every glob copy at or past 15.0.20", async () => {
  const packages = await lockPackages();

  assert.ok(
    packages["node_modules/glob"],
    "the Backstage package lock has the top-level glob copy",
  );

  assert.deepEqual(floorFailures(packages, "glob"), []);
});

test("refuses a nested glob copy below 15.0.20", () => {
  assert.deepEqual(
    floorFailures(
      {
        "node_modules/x/node_modules/glob": { version: "14.0.2" },
      },
      "glob",
    ),
    [
      "node_modules/x/node_modules/glob is 14.0.2; raise it to at least 15.0.20",
    ],
  );
});
