import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { atLeast, lockCopyFailures } from "./lock-copies.test-support.js";

const FIXED = "7.1.1";
const EXACT = /^\d+\.\d+\.\d+$/;
const CARET = /^\^\d+\.\d+\.\d+$/;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const lockfile = JSON.parse(
  readFileSync(join(root, "package-lock.json"), "utf8"),
);

test("cross-spawn is pinned to an exact version at or past the GHSA-w3gc-668g-rf8f fix", () => {
  const pin = manifest.overrides?.["cross-spawn"];
  assert.ok(pin !== undefined, "package.json overrides must pin cross-spawn");
  assert.match(
    pin,
    EXACT,
    "the cross-spawn pin is an exact version, not a range",
  );
  assert.ok(
    atLeast(pin, FIXED),
    `cross-spawn ${pin} is below the fixed ${FIXED}`,
  );
});

test("cross-spawn in the lockfile: every copy is the pin, at or past the fix", () => {
  const pin = manifest.overrides?.["cross-spawn"];
  const resolved = lockfile.packages["node_modules/cross-spawn"]?.version;
  assert.equal(
    resolved,
    pin,
    "package-lock.json must match the cross-spawn pin",
  );
  assert.deepEqual(
    lockCopyFailures(lockfile.packages, "cross-spawn", {
      pinOf: () => pin,
      fixedOf: () => FIXED,
    }),
    [],
  );
});

test("refuses a nested cross-spawn copy at 7.1.0", () => {
  const pin = manifest.overrides?.["cross-spawn"];
  const path = "node_modules/x/node_modules/cross-spawn";
  assert.deepEqual(
    lockCopyFailures(
      { [path]: { version: "7.1.0" } },
      "cross-spawn",
      { pinOf: () => pin, fixedOf: () => FIXED },
    ),
    [
      `${path} is 7.1.0, not the pin ${pin}`,
      `${path} is 7.1.0, below the fixed ${FIXED}`,
    ],
  );
});

test("every package that depends on cross-spawn declares a range the pin satisfies", () => {
  const pin = manifest.overrides?.["cross-spawn"];
  assert.ok(pin !== undefined, "package.json overrides must pin cross-spawn");
  const dependents = Object.entries(lockfile.packages).flatMap(
    ([path, meta]) => {
      const declared = {
        ...meta.dependencies,
        ...meta.optionalDependencies,
        ...meta.peerDependencies,
      };
      return declared["cross-spawn"] === undefined
        ? []
        : [[path, declared["cross-spawn"]]];
    },
  );
  assert.ok(
    dependents.length > 0,
    "the lockfile must name a cross-spawn dependent",
  );
  for (const [path, range] of dependents) {
    assert.match(
      range,
      CARET,
      `${path} declares ${range} on cross-spawn, not a caret range`,
    );
    const floor = range.slice(1);
    assert.equal(
      pin.split(".")[0],
      floor.split(".")[0],
      `the cross-spawn pin ${pin} leaves ${path}'s range ${range}`,
    );
    assert.ok(
      atLeast(pin, floor),
      `${path} declares ${range}, above the cross-spawn pin ${pin}`,
    );
  }
});
