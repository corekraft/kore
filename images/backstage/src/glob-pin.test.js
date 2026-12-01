import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// GHSA-qxr8-q827-836c is fixed in glob 14.0.6; the scan fails on any glob below it.
const FIXED = "14.0.6";
const EXACT = /^\d+\.\d+\.\d+$/;
const CARET = /^\^\d+\.\d+\.\d+$/;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const lockfile = JSON.parse(
  readFileSync(join(root, "package-lock.json"), "utf8"),
);

/** True when an exact x.y.z version is at or past the fixed version, compared part by part. */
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

test("glob is pinned to an exact version at or past the GHSA-qxr8-q827-836c fix", () => {
  const pin = manifest.overrides?.glob;
  assert.ok(pin !== undefined, "package.json overrides must pin glob");
  assert.match(pin, EXACT, "the glob pin is an exact version, not a range");
  assert.ok(atLeast(pin, FIXED), `glob ${pin} is below the fixed ${FIXED}`);
});

test("the lockfile resolves glob to the version the override pins", () => {
  const pin = manifest.overrides?.glob;
  const resolved = lockfile.packages["node_modules/glob"]?.version;
  assert.equal(resolved, pin, "package-lock.json must match the glob pin");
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
