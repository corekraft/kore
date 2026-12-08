import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const oxlint = join(here, "..", "..", "node_modules", ".bin", "oxlint");
const plugin = join(here, "plugin.mjs");

const SRC = "tools/harness/src/sample";
const SPEC = `${SRC}/unit.spec.ts`;

function lint(files, specs = [SPEC]) {
  const scratch = mkdtempSync(join(tmpdir(), "unit-spec-mock-"));
  try {
    for (const [path, source] of Object.entries(files)) {
      const file = join(scratch, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, source);
    }
    const config = join(scratch, "oxlint.json");
    writeFileSync(
      config,
      JSON.stringify({
        plugins: [],
        categories: { correctness: "off" },
        jsPlugins: [plugin],
        rules: { "kore/unit-spec-mock": "warn" },
      }),
    );
    const run = spawnSync(oxlint, ["-c", config, "-f", "json", ...specs], {
      cwd: scratch,
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    return JSON.parse(run.stdout)
      .diagnostics.map((d) => {
        assert.equal(d.code, "kore(unit-spec-mock)", d.message);
        return d.message.slice(0, d.message.indexOf(": "));
      })
      .sort();
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const DEP = "export function read(): number { return 1; }\n";
const UNIT = `import { read } from "./dep.js";\nexport const unit = () => read();\n`;
const specOf = (extra = "") =>
  `import { vi } from "vitest";\nimport { unit } from "./unit.js";\n${extra}\nunit();\nvi.fn();\n`;

const world = (extra, more = {}, unit = UNIT) => ({
  [`${SRC}/dep.ts`]: DEP,
  [`${SRC}/unit.ts`]: unit,
  [SPEC]: specOf(extra),
  ...more,
});

test("reports a behaving import of the unit that the spec does not mock", () => {
  assert.deepEqual(lint(world("")), [`unmocked ${SRC}/dep.ts`]);
});

test("accepts a spec that mocks every behaving import, in each vi.mock form", () => {
  assert.deepEqual(lint(world('vi.mock("./dep.js");')), []);
  assert.deepEqual(lint(world('vi.mock(import("./dep.js"));')), []);
  assert.deepEqual(lint(world('vi.doMock("./dep.js", () => ({}));')), []);
});

test("reports a behaving import of the spec itself", () => {
  const files = world(
    'vi.mock("./dep.js");\nimport { build } from "./build.js";\nbuild();',
    {
      [`${SRC}/build.ts`]:
        "export class Builder {}\nexport const build = () => new Builder();\n",
    },
  );
  assert.deepEqual(lint(files), [`unmocked ${SRC}/build.ts`]);
});

test("leaves types, error classes, UPPER_CASE constants and plain data real", () => {
  const unit = [
    'import type { Shape } from "./kinds.js";',
    'import { type Other, LIMIT, ParseError, NAMES, table, Kind, WrongError } from "./kinds.js";',
    "export const unit = (a?: Shape & Other) => [a, LIMIT, ParseError, NAMES, table, Kind, WrongError];",
  ].join("\n");
  const kinds = [
    "export type Shape = { a: 1 };",
    "export interface Other { b: 2 }",
    "export const LIMIT = 3;",
    "export class ParseError extends Error {}",
    "export class WrongError extends ParseError {}",
    'export const NAMES = new Set(["a"]);',
    'export const table = { a: "b", c: [1, { d: 2 }] } as const;',
    "export enum Kind { A }",
  ].join("\n");
  assert.deepEqual(lint(world("", { [`${SRC}/kinds.ts`]: kinds }, unit)), []);
});

test("treats an object of functions as behaviour, however it is exported", () => {
  const unit = `import { commands, listed } from "./dep.js";\nexport const unit = () => [commands, listed];\n`;
  const dep = [
    "function run() {}",
    "export const commands = { run } as const;",
    "const table = Object.freeze({ go: () => 1 });",
    "export { table as listed };",
  ].join("\n");
  assert.deepEqual(lint(world("", { [`${SRC}/dep.ts`]: dep }, unit)), [
    `unmocked ${SRC}/dep.ts`,
  ]);
});

test("follows a barrel to the module that has the behaviour", () => {
  const unit = `import { read } from "../other/index.js";\nexport const unit = () => read();\n`;
  const files = world(
    "",
    {
      "tools/harness/src/other/index.ts": 'export * from "./deep.js";\n',
      "tools/harness/src/other/deep.ts": DEP,
    },
    unit,
  );
  assert.deepEqual(lint(files), ["unmocked tools/harness/src/other/index.ts"]);
});

test("leaves test fixtures real, but not support code that production imports", () => {
  const extra = [
    'vi.mock("./dep.js");',
    'import { a } from "./world.fixtures.js";',
    'import { b } from "./unit-support.js";',
    'import { c } from "../testing/index.js";',
    'import { d } from "./shared-support.js";',
    'import { fakeClock } from "./clock.js";',
    "a(); b(); c(); d(); fakeClock();",
  ].join("\n");
  const fn = (name) => `export function ${name}() {}\n`;
  const files = world(extra, {
    [`${SRC}/world.fixtures.ts`]: fn("a"),
    [`${SRC}/unit-support.ts`]: fn("b"),
    "tools/harness/src/testing/index.ts": fn("c"),
    [`${SRC}/shared-support.ts`]: fn("d"),
    [`${SRC}/other.ts`]: 'import { d } from "./shared-support.js";\nd();\n',
    [`${SRC}/clock.ts`]: fn("fakeClock"),
  });
  assert.deepEqual(lint(files), [`unmocked ${SRC}/shared-support.ts`]);
});

test("leaves the support code of a tests directory real", () => {
  const spec = "tools/harness/tests/scan.spec.ts";
  const files = {
    "tools/harness/src/index.ts": "export const used = 1;\n",
    "tools/harness/tests/scan-support.ts": DEP,
    "tools/harness/tests/tree-support.ts": DEP,
    [spec]: [
      'import { read } from "./scan-support.js";',
      'import { read as walk } from "./tree-support.js";',
      "read();",
      "walk();",
    ].join("\n"),
  };
  assert.deepEqual(lint(files, [spec]), []);
});

test("reports a vi.mock path that does not resolve", () => {
  const files = world('vi.mock("./dep.js");\nvi.mock("./gone.js");');
  assert.deepEqual(lint(files), ["unresolved-mock ./gone.js"]);
});

test("reports an unmocked child_process in the unit or the spec", () => {
  const unit = `import { spawn } from "node:child_process";\nexport const unit = () => spawn("x");\n`;
  assert.deepEqual(lint(world("", {}, unit)), [
    "real-process unit node:child_process",
  ]);
  assert.deepEqual(lint(world('vi.mock("node:child_process");', {}, unit)), []);
  assert.deepEqual(lint(world('vi.mock("child_process");', {}, unit)), []);
  const own = world(
    'vi.mock("./dep.js");\nimport { execa } from "execa";\nexeca("x");',
  );
  assert.deepEqual(lint(own), ["real-process spec execa"]);
});

test("reports an unmocked node:fs in the unit but not in the spec", () => {
  const unit = `import { readFileSync } from "node:fs";\nexport const unit = () => readFileSync("x");\n`;
  assert.deepEqual(lint(world("", {}, unit)), ["real-fs node:fs"]);
  const own = world('vi.mock("./dep.js");\nimport "node:fs";');
  assert.deepEqual(lint(own), []);
});

test("reports a partial mock that leaves a used function real", () => {
  const unit = `import { read, write } from "./dep.js";\nexport const unit = () => write(read());\n`;
  const dep = `${DEP}export function write(n: number) { return n; }\n`;
  const partial = (body) =>
    world(
      `vi.mock("./dep.js", async (importOriginal) => ({ ...(await importOriginal()), ${body} }));`,
      { [`${SRC}/dep.ts`]: dep },
      unit,
    );
  assert.deepEqual(lint(partial("read: vi.fn(), write: vi.fn()")), []);
  assert.deepEqual(lint(partial("read: vi.fn()")), [
    `partial-mock ${SRC}/dep.ts`,
  ]);
  const passThrough = world(
    'vi.mock("./dep.js", async (importOriginal) => { const actual = await importOriginal(); return { ...actual, read: vi.fn(), write: actual.write }; });',
    { [`${SRC}/dep.ts`]: dep },
    unit,
  );
  assert.deepEqual(lint(passThrough), [`partial-mock ${SRC}/dep.ts`]);
});

test("reports vi.importActual of a module that is not partly mocked", () => {
  const files = world(
    'vi.mock("./dep.js");\nawait vi.importActual("./dep.js");',
  );
  assert.deepEqual(lint(files), [`import-actual ${SRC}/dep.ts`]);
});

test("takes the unit from the spec name when the spec names a case of it", () => {
  const spec = `${SRC}/unit-errors.spec.ts`;
  const files = {
    [`${SRC}/dep.ts`]: DEP,
    [`${SRC}/unit.ts`]: UNIT,
    [spec]: 'import { unit } from "./unit.js";\nunit();\n',
  };
  assert.deepEqual(lint(files, [spec]), [`unmocked ${SRC}/dep.ts`]);
});

test("applies to the unit tier only", () => {
  const body = 'import { read } from "./dep.js";\nread();\n';
  const specs = [
    "tools/harness/integration/sample/unit.spec.ts",
    "tools/kore/src/sample/unit.live.spec.ts",
    "tools/kore/tests/unit.spec.ts",
    `${SRC}/other.ts`,
  ];
  const files = Object.fromEntries(
    specs.flatMap((path) => [
      [path, body],
      [join(dirname(path), "dep.ts"), DEP],
    ]),
  );
  assert.deepEqual(lint(files, specs), []);
});
