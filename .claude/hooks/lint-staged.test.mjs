import assert from "node:assert/strict";
import { test } from "./node-test-shim.mjs";

import { configFor } from "../../tools/kore/lint-staged.config.js";

const matches = (glob, file) => {
  const pattern = glob
    .replace(/[.]/g, "\\.")
    .replace(/\*\*\//g, "(.+/)?")
    .replace(/\*/g, "[^/]*")
    .replace(/\{([^}]+)\}/g, (_, alts) => `(${alts.split(",").join("|")})`);
  return new RegExp(`^${pattern}$`).test(file);
};

const commandsFor = (file, config = configFor(false)) =>
  Object.entries(config)
    .filter(([glob]) => matches(glob, file))
    .flatMap(([, commands]) => commands);

test("staged harness sources are linted with the harness oxlint and formatted with its prettier", () => {
  const commands = commandsFor("tools/harness/src/cli/cli.ts");
  assert.ok(
    commands.some(
      (c) =>
        c.startsWith("tools/harness/node_modules/.bin/oxlint ") &&
        c.includes("--deny-warnings"),
    ),
  );
  assert.ok(
    commands.some((c) =>
      c.startsWith("tools/harness/node_modules/.bin/prettier --write"),
    ),
  );
  assert.ok(!commands.some((c) => c.startsWith("tools/kore/")));
});

test("with the type-aware-lint-in-ci flag on, a staged TypeScript source is linted without the type-aware rules, so a commit starts no tsgolint", () => {
  for (const file of ["tools/kore/src/a.ts", "tools/harness/src/cli/cli.ts"]) {
    const lints = commandsFor(file, configFor(true)).filter((c) =>
      c.includes("oxlint"),
    );
    assert.ok(lints.length > 0, `${file} has no oxlint command`);
    assert.ok(
      lints.every((c) => !c.includes("--type-aware")),
      `${file} runs a type-aware lint`,
    );
  }
});

test("with the type-aware-lint-in-ci flag off, the lint-staged config is exactly the config it had before the flag", () => {
  assert.deepEqual(configFor(false), {
    "tools/kore/src/**/*.ts": [
      "tools/kore/node_modules/.bin/oxlint --type-aware --fix --deny-warnings",
      "tools/kore/node_modules/.bin/prettier --write",
    ],
    "tools/kore/{package.json,tsconfig.json,.oxlintrc.json,.prettierrc.json,commitlint.config.js,lint-staged.config.js}":
      ["tools/kore/node_modules/.bin/prettier --write"],
    "tools/harness/{src,tests}/**/*.ts": [
      "tools/harness/node_modules/.bin/oxlint --type-aware --fix --deny-warnings",
      "tools/harness/node_modules/.bin/prettier --write",
    ],
    "tools/harness/{package.json,tsconfig.json,.oxlintrc.json,.prettierrc.json,vitest.config.ts}":
      ["tools/harness/node_modules/.bin/prettier --write"],
  });
});

test("with the type-aware-lint-in-ci flag off, a staged TypeScript source keeps the exact type-aware lint command it had before the flag", () => {
  assert.deepEqual(
    commandsFor("tools/kore/src/a.ts", configFor(false)).filter((c) =>
      c.includes("oxlint"),
    ),
    ["tools/kore/node_modules/.bin/oxlint --type-aware --fix --deny-warnings"],
  );
  assert.deepEqual(
    commandsFor("tools/harness/src/cli/cli.ts", configFor(false)).filter((c) =>
      c.includes("oxlint"),
    ),
    [
      "tools/harness/node_modules/.bin/oxlint --type-aware --fix --deny-warnings",
    ],
  );
});

test("staged harness tests are linted and formatted too", () => {
  assert.ok(commandsFor("tools/harness/tests/a.ts").length >= 2);
});

test("staged harness config files are formatted with the harness prettier", () => {
  const commands = commandsFor("tools/harness/package.json");
  assert.deepEqual(commands, [
    "tools/harness/node_modules/.bin/prettier --write",
  ]);
});

test("kore sources keep their kore tools", () => {
  const commands = commandsFor("tools/kore/src/a.ts");
  assert.ok(commands.every((c) => c.startsWith("tools/kore/")));
});

test("unrelated files run no lint-staged commands", () => {
  assert.deepEqual(commandsFor("README.md"), []);
  assert.deepEqual(commandsFor("skills/bin/harness.mjs"), []);
});
