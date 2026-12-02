import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Each package is pinned past the lowest fixed version of every advisory osv-scanner reports on it
// (the scan-vulns task fails on any copy below it). The pin is an exact override in package.json.
const PINNED = [
  {
    name: "http-proxy-middleware",
    fixed: "2.0.12",
    advisory: "GHSA-hvp5-3mrg-q5hg",
  },
  {
    name: "minimatch",
    fixed: "11.0.8",
    advisory: "GHSA-c859-jr93-m5j4, GHSA-cf2h-pxjq-68xw, GHSA-hqmv-qgp3-jx75",
  },
  { name: "node-forge", fixed: "1.4.4", advisory: "GHSA-w73w-hhm4-q25p" },
  {
    name: "tar",
    fixed: "8.0.2",
    advisory: "GHSA-25mm-r35j-6hgm, GHSA-7c32-79xj-j3jp",
  },
];
const EXACT = /^\d+\.\d+\.\d+$/;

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

for (const { name, fixed, advisory } of PINNED) {
  test(`${name} is pinned to an exact version at or past its advisory fix (${advisory})`, () => {
    const pin = manifest.overrides?.[name];
    assert.ok(pin !== undefined, `package.json overrides must pin ${name}`);
    assert.match(
      pin,
      EXACT,
      `the ${name} pin is an exact version, not a range`,
    );
    assert.ok(
      atLeast(pin, fixed),
      `${name} ${pin} is below the fixed ${fixed}`,
    );
  });

  test(`the lockfile resolves ${name} to the override pin, and every copy is at or past the fix`, () => {
    const pin = manifest.overrides?.[name];
    assert.equal(
      lockfile.packages[`node_modules/${name}`]?.version,
      pin,
      `package-lock.json must resolve ${name} to its pin`,
    );
    const copies = Object.entries(lockfile.packages).filter(
      ([path]) =>
        path === `node_modules/${name}` ||
        path.endsWith(`/node_modules/${name}`),
    );
    for (const [path, meta] of copies) {
      assert.ok(
        atLeast(meta.version, fixed),
        `${path} is ${meta.version}, below the fixed ${fixed}`,
      );
    }
  });
}
