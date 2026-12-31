import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const PINNED = [
  {
    name: "http-proxy-middleware",
    fixed: "2.0.12",
    advisory: "GHSA-hvp5-3mrg-q5hg",
  },
  {
    name: "minimatch",
    fixed: "11.0.25",
    advisory:
      "GHSA-3924-r96c-gp9w, GHSA-c859-jr93-m5j4, GHSA-cf2h-pxjq-68xw, GHSA-hqmv-qgp3-jx75, GHSA-p9q2-3w37-w9wr",
  },
  {
    name: "node-forge",
    fixed: "1.5.0",
    advisory: "GHSA-w73w-hhm4-q25p, GHSA-4f24-j528-49r3",
  },
  {
    name: "tar",
    fixed: "8.2.3",
    advisory:
      "GHSA-25mm-r35j-6hgm, GHSA-7c32-79xj-j3jp, GHSA-9pfw-68pj-348w, GHSA-2h56-6pjq-xv8m, GHSA-5vw7-xqq4-x9hg, GHSA-q6pp-gp3x-fc7h, GHSA-4fq2-59rh-c7cw",
  },
  {
    name: "ws",
    fixed: "8.23.4",
    advisory:
      "GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr, GHSA-25qv-j4h4-x525, GHSA-8862-65x6-997w",
  },
];
const JS_YAML_ADVISORY = "GHSA-2xrw-5p2q-h55j";
const JS_YAML_ROOT_FIXED = "4.3.3";
const JS_YAML_NESTED_FIXED = "3.15.3";
const READ_YAML_FILE_JS_YAML =
  "node_modules/read-yaml-file/node_modules/js-yaml";
const EXACT = /^\d+\.\d+\.\d+$/;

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

function jsYamlFailures(packages, rootPin, nestedPin) {
  const failures = [];
  for (const [path, meta] of Object.entries(packages)) {
    if (!isCopyOf(path, "js-yaml")) {
      continue;
    }
    const nested = path === READ_YAML_FILE_JS_YAML;
    const pin = nested ? nestedPin : rootPin;
    const fixed = nested ? JS_YAML_NESTED_FIXED : JS_YAML_ROOT_FIXED;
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

test(`js-yaml is pinned to an exact version at or past its advisory fix (${JS_YAML_ADVISORY})`, () => {
  const pin = manifest.overrides?.["js-yaml"];
  assert.ok(pin !== undefined, "package.json overrides must pin js-yaml");
  assert.match(pin, EXACT, "the js-yaml pin is an exact version, not a range");
  assert.ok(
    atLeast(pin, JS_YAML_ROOT_FIXED),
    `js-yaml ${pin} is below the fixed ${JS_YAML_ROOT_FIXED}`,
  );
});

test(`the nested read-yaml-file copy of js-yaml is pinned to an exact version at or past its advisory fix (${JS_YAML_ADVISORY})`, () => {
  const pin = manifest.overrides?.["read-yaml-file"]?.["js-yaml"];
  assert.ok(
    pin !== undefined,
    "package.json overrides must pin read-yaml-file's js-yaml",
  );
  assert.match(
    pin,
    EXACT,
    "the read-yaml-file js-yaml pin is an exact version, not a range",
  );
  assert.ok(
    atLeast(pin, JS_YAML_NESTED_FIXED),
    `read-yaml-file js-yaml ${pin} is below the fixed ${JS_YAML_NESTED_FIXED}`,
  );
});

test(`the lockfile resolves each js-yaml copy to its pin and at or past its own fixed version (${JS_YAML_ADVISORY})`, () => {
  const rootPin = manifest.overrides?.["js-yaml"];
  const nestedPin = manifest.overrides?.["read-yaml-file"]?.["js-yaml"];
  assert.equal(
    lockfile.packages["node_modules/js-yaml"]?.version,
    rootPin,
    "package-lock.json must resolve js-yaml to its pin",
  );
  assert.equal(
    lockfile.packages[READ_YAML_FILE_JS_YAML]?.version,
    nestedPin,
    "package-lock.json must resolve read-yaml-file's js-yaml to its pin",
  );
  assert.deepEqual(jsYamlFailures(lockfile.packages, rootPin, nestedPin), []);
});

test("refuses a nested js-yaml copy at 4.3.2", () => {
  const path = "node_modules/x/node_modules/js-yaml";
  assert.deepEqual(
    jsYamlFailures(
      { [path]: { version: "4.3.2" } },
      JS_YAML_ROOT_FIXED,
      JS_YAML_NESTED_FIXED,
    ),
    [
      `${path} is 4.3.2, not the pin ${JS_YAML_ROOT_FIXED}`,
      `${path} is 4.3.2, below the fixed ${JS_YAML_ROOT_FIXED}`,
    ],
  );
});

test("takes a nested js-yaml copy at 4.3.3", () => {
  const path = "node_modules/x/node_modules/js-yaml";
  assert.deepEqual(
    jsYamlFailures(
      { [path]: { version: "4.3.3" } },
      JS_YAML_ROOT_FIXED,
      JS_YAML_NESTED_FIXED,
    ),
    [],
  );
});

test("refuses the read-yaml-file js-yaml copy at 3.15.2", () => {
  assert.deepEqual(
    jsYamlFailures(
      { [READ_YAML_FILE_JS_YAML]: { version: "3.15.2" } },
      JS_YAML_ROOT_FIXED,
      JS_YAML_NESTED_FIXED,
    ),
    [
      `${READ_YAML_FILE_JS_YAML} is 3.15.2, not the pin ${JS_YAML_NESTED_FIXED}`,
      `${READ_YAML_FILE_JS_YAML} is 3.15.2, below the fixed ${JS_YAML_NESTED_FIXED}`,
    ],
  );
});

test("refuses a deeper read-yaml-file js-yaml copy at 3.15.3 with the 4.3.3 floor", () => {
  const path = "node_modules/x/node_modules/read-yaml-file/node_modules/js-yaml";
  assert.deepEqual(
    jsYamlFailures(
      { [path]: { version: "3.15.3" } },
      JS_YAML_ROOT_FIXED,
      JS_YAML_NESTED_FIXED,
    ),
    [
      `${path} is 3.15.3, not the pin ${JS_YAML_ROOT_FIXED}`,
      `${path} is 3.15.3, below the fixed ${JS_YAML_ROOT_FIXED}`,
    ],
  );
});

test("takes a deeper read-yaml-file js-yaml copy at 4.3.3", () => {
  const path = "node_modules/x/node_modules/read-yaml-file/node_modules/js-yaml";
  assert.deepEqual(
    jsYamlFailures(
      { [path]: { version: "4.3.3" } },
      JS_YAML_ROOT_FIXED,
      JS_YAML_NESTED_FIXED,
    ),
    [],
  );
});

for (const { name, fixed, advisory } of PINNED) {
  const pin = manifest.overrides?.[name];
  const nested = `node_modules/x/node_modules/${name}`;
  const wrongVersions = ["0.0.0", "99.99.99"];
  if (fixed !== pin) {
    wrongVersions.push(fixed);
  }

  test(`${name} is pinned to an exact version at or past its advisory fix (${advisory})`, () => {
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
    assert.ok(
      lockfile.packages[`node_modules/${name}`],
      `package-lock.json must contain the top-level ${name} copy`,
    );
    assert.equal(
      lockfile.packages[`node_modules/${name}`]?.version,
      pin,
      `package-lock.json must resolve ${name} to its pin`,
    );
    assert.deepEqual(lockCopyFailures(lockfile.packages, name, pin, fixed), []);
  });

  test(`takes a nested ${name} copy at the pin ${pin}`, () => {
    assert.deepEqual(
      lockCopyFailures({ [nested]: { version: pin } }, name, pin, fixed),
      [],
    );
  });

  for (const version of wrongVersions) {
    test(`refuses a nested ${name} copy at ${version}`, () => {
      const expected = [`${nested} is ${version}, not the pin ${pin}`];
      if (!atLeast(version, fixed)) {
        expected.push(`${nested} is ${version}, below the fixed ${fixed}`);
      }
      assert.deepEqual(
        lockCopyFailures({ [nested]: { version } }, name, pin, fixed),
        expected,
      );
    });
  }
}
