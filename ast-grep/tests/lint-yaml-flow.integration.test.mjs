import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "../../.claude/hooks/node-test-shim.mjs";
import { fixMultilineFlow, multilineFlow } from "../lint-yaml-flow.mjs";

const long = "a".repeat(50);

function lintFile(text, ...others) {
  const dir = mkdtempSync(join(tmpdir(), "yaml-flow-"));
  const file = join(dir, "a.yaml");
  try {
    writeFileSync(file, text);
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL("../lint-yaml-flow-main.mjs", import.meta.url)),
        "--",
        file,
        ...others,
      ],
      {
        cwd: fileURLToPath(new URL("../..", import.meta.url)),
        encoding: "utf8",
      },
    );
    return { file, status, stdout, stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the command passes a named Helm template that does not parse, and reports it as skipped", () => {
  const { file, status, stdout, stderr } = lintFile(
    "{{- if .Values.on }}\na: 1\n{{- end }}\n",
  );
  assert.equal(
    stderr,
    `${file}: skipped, not plain YAML (a Helm template?)\n0 found in 1 files, 1 skipped\n`,
  );
  assert.equal(stdout, "");
  assert.equal(status, 0);
});

test("the command skips an exempt path and still reports the other files", () => {
  const { file, status, stdout, stderr } = lintFile(
    `a: [${long}, ${long}]\n`,
    "infra/charts/platform-apis/templates/service-xrd.yaml",
  );
  assert.equal(
    stdout,
    `${file}:1:4 [] formats to more than one line; use block style\n`,
  );
  assert.equal(stderr, "1 found in 2 files, 0 skipped\n");
  assert.equal(status, 1);
});

test("the command fails on a multi-line collection and names its place and fix", () => {
  const { file, status, stdout } = lintFile(`a: [${long}, ${long}]\n`);
  assert.equal(
    stdout,
    `${file}:1:4 [] formats to more than one line; use block style\n`,
  );
  assert.equal(status, 1);
});

test("allows {} and [] that format to one line, even when written on several", async () => {
  assert.deepEqual(
    await multilineFlow("a: {}\nb: []\nc: { d: [1, 2] }\ne: {f: 1,\n  g: 2}\n"),
    [],
  );
});

test("reports {} and [] that format to several lines, at their source line", async () => {
  assert.deepEqual(
    await multilineFlow(
      `ok: [1]\nmap: {x: ${long}, y: ${long}}\nlist: [${long}, ${long}]\n`,
    ),
    [
      { line: 2, column: 6, kind: "{}" },
      { line: 3, column: 7, kind: "[]" },
    ],
  );
});

test("reports a nested collection once, at the outermost bracket", async () => {
  assert.deepEqual(await multilineFlow(`a: {b: [${long}, ${long}]}\n`), [
    { line: 1, column: 4, kind: "{}" },
  ]);
});

test("ignores brackets in strings and block scalars", async () => {
  assert.deepEqual(
    await multilineFlow('a: "{"\nb: |\n  {\n    x\n  }\n  [\n  ]\n'),
    [],
  );
});

test("allows a document that is JSON from its root, and still checks the others", async () => {
  assert.deepEqual(
    await multilineFlow(
      `{"a": "${long}", "b": "${long}"}\n---\nc: [${long}, ${long}]\n`,
    ),
    [{ line: 3, column: 4, kind: "[]" }],
  );
});

test("ignores a template expression", async () => {
  assert.deepEqual(await multilineFlow(`a: {{ ${long}, ${long} }}\n`), []);
});

test("fix turns only the collections that need several lines into block style", async () => {
  assert.equal(
    await fixMultilineFlow(
      `a: {"b":[${long}, ${long}], c: {d: 1}, e}\nl:\n  - {x: ${long}, y: ${long}}\nok: { z: 1 }\n`,
    ),
    `a:\n  "b":\n    - ${long}\n    - ${long}\n  c: {d: 1}\n  e:\nl:\n  - x: ${long}\n    y: ${long}\nok: { z: 1 }\n`,
  );
});

test("fix keeps template expressions as written", async () => {
  assert.equal(
    await fixMultilineFlow(
      `a:\n  { name: ${long}, store: {{ .Values.platform.secretStore | quote }} }\n`,
    ),
    `a:\n  name: ${long}\n  store: {{ .Values.platform.secretStore | quote }}\n`,
  );
});

test("fix leaves a collection that holds a comment, a tag or an anchor", async () => {
  for (const text of [
    `a: [\n  ${long}, # why\n  ${long}\n]\n`,
    `a: !t [${long}, ${long}]\n`,
    `a: &t [${long}, ${long}]\n`,
  ])
    assert.equal(await fixMultilineFlow(text), text);
});
