import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// GHSA-ghv9-86vm-4v8m is fixed in cross-spawn 7.1.0; the scan fails on any cross-spawn below it.
const FIXED = "7.1.0";
const EXACT = /^\d+\.\d+\.\d+$/;
const CARET = /^\^\d+\.\d+\.\d+$/;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const lockfile = JSON.parse(
  readFileSync(join(root, "package-lock.json"), "utf8"),
);

/** True when an exact x.y.z version is at or past the floor, compared part by part. */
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

test("cross-spawn is pinned to an exact version at or past the GHSA-ghv9-86vm-4v8m fix", () => {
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

test("the lockfile resolves cross-spawn to the version the override pins", () => {
  const pin = manifest.overrides?.["cross-spawn"];
  const resolved = lockfile.packages["node_modules/cross-spawn"]?.version;
  assert.equal(
    resolved,
    pin,
    "package-lock.json must match the cross-spawn pin",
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
