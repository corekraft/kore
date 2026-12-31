import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const FIXED = "15.0.20";
const MINIMATCH_FIXED = "11.0.25";
const ADVISORIES =
  "GHSA-hp5p-9wvv-f553, GHSA-c2rc-mfgr-7g6v, GHSA-ph72-6qx5-m2gq, GHSA-w4g8-mp59-hhc3";
const EXACT = /^\d+\.\d+\.\d+$/;
const CARET = /^\^\d+\.\d+\.\d+$/;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const lockfile = JSON.parse(
  readFileSync(join(root, "package-lock.json"), "utf8"),
);

function atLeast(version, floor) {
  const got = version.split(".").map(Number);
  const want = floor.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (got[i] !== want[i]) {
      return got[i] > want[i];
    }
  }
  return true;
}

function isCopyOf(path, name) {
  return (
    path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`)
  );
}

function lockCopyFailures(packages, name, pin, fixed) {
  const failures = [];
  for (const [path, meta] of Object.entries(packages)) {
    if (!isCopyOf(path, name)) {
      continue;
    }
    const version = meta.version;
    if (version === undefined) {
      failures.push(`${path} has no version`);
      continue;
    }
    if (version !== pin) {
      failures.push(`${path} is ${version}, not the pin ${pin}`);
    }
    if (!atLeast(version, fixed)) {
      failures.push(`${path} is ${version}, below the fixed ${fixed}`);
    }
  }
  return failures;
}

test(`glob is pinned to an exact version at or past its advisory fixes (${ADVISORIES})`, () => {
  const pin = manifest.overrides?.glob;
  assert.ok(pin !== undefined, "package.json overrides must pin glob");
  assert.match(pin, EXACT, "the glob pin is an exact version, not a range");
  assert.ok(atLeast(pin, FIXED), `glob ${pin} is below the fixed ${FIXED}`);
});

test("the lockfile resolves every glob copy to the override pin and at or past 15.0.20", () => {
  const pin = manifest.overrides?.glob;
  assert.equal(
    lockfile.packages["node_modules/glob"]?.version,
    pin,
    "package-lock.json must match the glob pin",
  );
  assert.deepEqual(lockCopyFailures(lockfile.packages, "glob", pin, FIXED), []);
});

test("refuses a nested glob copy at 14.0.2", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/glob";
  assert.deepEqual(
    lockCopyFailures({ [path]: { version: "14.0.2" } }, "glob", pin, FIXED),
    [
      `${path} is 14.0.2, not the pin ${pin}`,
      `${path} is 14.0.2, below the fixed ${FIXED}`,
    ],
  );
});

test("takes a nested glob copy at 15.0.20", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/glob";
  assert.deepEqual(
    lockCopyFailures({ [path]: { version: "15.0.20" } }, "glob", pin, FIXED),
    [],
  );
});

test("refuses a nested glob copy at 15.0.21 because the pin is 15.0.20", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/glob";
  assert.deepEqual(
    lockCopyFailures({ [path]: { version: "15.0.21" } }, "glob", pin, FIXED),
    [`${path} is 15.0.21, not the pin ${pin}`],
  );
});

test("refuses a deeper nested glob copy at 14.0.2", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/y/node_modules/glob";
  assert.deepEqual(
    lockCopyFailures({ [path]: { version: "14.0.2" } }, "glob", pin, FIXED),
    [
      `${path} is 14.0.2, not the pin ${pin}`,
      `${path} is 14.0.2, below the fixed ${FIXED}`,
    ],
  );
});

test("minimatch is pinned to an exact version that satisfies glob's minimatch range", () => {
  const pin = manifest.overrides?.minimatch;
  assert.ok(pin !== undefined, "package.json overrides must pin minimatch");
  assert.match(
    pin,
    EXACT,
    "the minimatch pin is an exact version, not a range",
  );
  const range = lockfile.packages["node_modules/glob"]?.dependencies?.minimatch;
  assert.match(range ?? "", CARET, "glob declares a caret range on minimatch");
  const floor = range.slice(1);
  assert.equal(
    pin.split(".")[0],
    floor.split(".")[0],
    "the minimatch pin stays in glob's major",
  );
  assert.ok(atLeast(pin, floor), `minimatch ${pin} is below glob's ${range}`);
  const resolved = lockfile.packages["node_modules/minimatch"]?.version;
  assert.equal(
    resolved,
    pin,
    "package-lock.json must resolve minimatch to its pin",
  );
});

test("the lockfile resolves every minimatch copy to the override pin and at or past 11.0.25", () => {
  const pin = manifest.overrides?.minimatch;
  assert.equal(
    lockfile.packages["node_modules/minimatch"]?.version,
    pin,
    "package-lock.json must resolve minimatch to its pin",
  );
  assert.deepEqual(
    lockCopyFailures(lockfile.packages, "minimatch", pin, MINIMATCH_FIXED),
    [],
  );
});

test("refuses a nested minimatch copy at 11.0.25", () => {
  const pin = manifest.overrides?.minimatch;
  const path = "node_modules/x/node_modules/minimatch";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { version: "11.0.25" } },
      "minimatch",
      pin,
      MINIMATCH_FIXED,
    ),
    [`${path} is 11.0.25, not the pin ${pin}`],
  );
});

test("takes a nested minimatch copy at 11.0.31", () => {
  const pin = manifest.overrides?.minimatch;
  const path = "node_modules/x/node_modules/minimatch";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { version: "11.0.31" } },
      "minimatch",
      pin,
      MINIMATCH_FIXED,
    ),
    [],
  );
});
