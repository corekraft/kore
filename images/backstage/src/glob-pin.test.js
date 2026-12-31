import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { atLeast, lockCopyFailures } from "./lock-copies.test-support.js";

const FIXED = "15.0.20";
const ADVISORIES =
  "GHSA-hp5p-9wvv-f553, GHSA-c2rc-mfgr-7g6v, GHSA-ph72-6qx5-m2gq, GHSA-w4g8-mp59-hhc3";
const EXACT = /^\d+\.\d+\.\d+$/;
const CARET = /^\^\d+\.\d+\.\d+$/;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const lockfile = JSON.parse(
  readFileSync(join(root, "package-lock.json"), "utf8"),
);

test(`glob is pinned to an exact version at or past its advisory fixes (${ADVISORIES})`, () => {
  const pin = manifest.overrides?.glob;
  assert.ok(pin !== undefined, "package.json overrides must pin glob");
  assert.match(pin, EXACT, "the glob pin is an exact version, not a range");
  assert.ok(atLeast(pin, FIXED), `glob ${pin} is below the fixed ${FIXED}`);
});

test(`glob in the lockfile: every copy is the pin, at or past the fix (pin ${manifest.overrides?.glob}, fix ${FIXED})`, () => {
  const pin = manifest.overrides?.glob;
  assert.equal(
    lockfile.packages["node_modules/glob"]?.version,
    pin,
    "package-lock.json must match the glob pin",
  );
  assert.deepEqual(
    lockCopyFailures(lockfile.packages, "glob", {
      pinOf: () => pin,
      fixedOf: () => FIXED,
    }),
    [],
  );
});

test("refuses a nested glob copy at 14.0.2", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/glob";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { version: "14.0.2" } },
      "glob",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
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
    lockCopyFailures(
      { [path]: { version: "15.0.20" } },
      "glob",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
    [],
  );
});

test("refuses a nested glob copy at 15.0.21 because the pin is 15.0.20", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/glob";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { version: "15.0.21" } },
      "glob",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
    [`${path} is 15.0.21, not the pin ${pin}`],
  );
});

test("refuses a deeper nested glob copy at 14.0.2", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/y/node_modules/glob";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { version: "14.0.2" } },
      "glob",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
    [
      `${path} is 14.0.2, not the pin ${pin}`,
      `${path} is 14.0.2, below the fixed ${FIXED}`,
    ],
  );
});

test("refuses a glob alias node_modules/zz-alias at 14.0.2", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/zz-alias";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { name: "glob", version: "14.0.2" } },
      "glob",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
    [
      `${path} is 14.0.2, not the pin ${pin}`,
      `${path} is 14.0.2, below the fixed ${FIXED}`,
    ],
  );
});

test("refuses a nested glob alias at 14.0.2", () => {
  const pin = manifest.overrides?.glob;
  const path = "node_modules/x/node_modules/zz-alias";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { name: "glob", version: "14.0.2" } },
      "glob",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
    [
      `${path} is 14.0.2, not the pin ${pin}`,
      `${path} is 14.0.2, below the fixed ${FIXED}`,
    ],
  );
});

test("takes node_modules/@s/glob at 14.0.2 because it is another package", () => {
  const pin = manifest.overrides?.glob;
  assert.deepEqual(
    lockCopyFailures(
      { "node_modules/@s/glob": { version: "14.0.2" } },
      "glob",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
    [],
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
