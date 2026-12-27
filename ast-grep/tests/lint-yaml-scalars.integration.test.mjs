import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "../../.claude/hooks/node-test-shim.mjs";
import { findUnquotedWords } from "../lint-yaml-scalars.mjs";

const words = [
  "y",
  "Y",
  "yes",
  "Yes",
  "YES",
  "n",
  "N",
  "no",
  "No",
  "NO",
  "on",
  "On",
  "ON",
  "off",
  "Off",
  "OFF",
  "null",
  "Null",
  "NULL",
  "~",
];

const finding =
  "is a plain value that YAML 1.1 readers, such as the platform, read as a boolean or null. Put it in quotes";

function lintFile(text) {
  const dir = mkdtempSync(join(tmpdir(), "yaml-scalars-"));
  const file = join(dir, "a.yaml");
  try {
    writeFileSync(file, text);
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("../lint-yaml-scalars-main.mjs", import.meta.url),
        ),
        "--",
        file,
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

test("finds a plain value that is a reserved word, at its line and column", () => {
  assert.deepEqual(findUnquotedWords("a: 1\nb: yes\n"), [
    { line: 2, column: 4, word: "yes", kind: "value" },
  ]);
});

test("finds each letter case that YAML 1.1 reads as a boolean or null", () => {
  for (const word of words)
    assert.deepEqual(findUnquotedWords(`a: ${word}\n`), [
      { line: 1, column: 4, word, kind: "value" },
    ]);
});

test("finds a plain key that is a reserved word and names it a key", () => {
  assert.deepEqual(findUnquotedWords("on: 1\n"), [
    { line: 1, column: 1, word: "on", kind: "key" },
  ]);
});

test("finds a reserved word inside a flow collection", () => {
  assert.deepEqual(findUnquotedWords("a: {b: yes, c: [n]}\n"), [
    { line: 1, column: 8, word: "yes", kind: "value" },
    { line: 1, column: 17, word: "n", kind: "value" },
  ]);
});

test("accepts the same words in single or double quotes, as a key or a value", () => {
  assert.deepEqual(
    findUnquotedWords(`a: "yes"\nb: 'NULL'\n"on": 'n'\n'off': "~"\n`),
    [],
  );
});

test("accepts a plain word that only contains a reserved word", () => {
  assert.deepEqual(
    findUnquotedWords("a: yesterday\nb: online\nc: nothing\nd: Yep\n"),
    [],
  );
});

test("ignores a reserved word inside a block scalar or a comment", () => {
  assert.deepEqual(findUnquotedWords("a: |\n  yes\nb: 1 # no\n"), []);
});

test("throws on a document that does not parse", () => {
  assert.throws(() => findUnquotedWords("a: [\n"));
});

test("the command fails on an unquoted value and names the file, line and word", () => {
  const { file, status, stdout, stderr } = lintFile("a:\n  b: yes\n");
  assert.equal(stdout, `${file}:2:6 yes ${finding}: "yes"\n`);
  assert.equal(stderr, "1 found in 1 files, 0 not valid YAML\n");
  assert.equal(status, 1);
});

test("the command fails on an unquoted key", () => {
  const { file, status, stdout } = lintFile("no: 1\n");
  assert.equal(
    stdout,
    `${file}:1:1 no ${finding.replace("value", "key")}: "no"\n`,
  );
  assert.equal(status, 1);
});

test("the command passes the same value in quotes", () => {
  const { status, stdout, stderr } = lintFile('a:\n  b: "yes"\n');
  assert.equal(stdout, "");
  assert.equal(stderr, "0 found in 1 files, 0 not valid YAML\n");
  assert.equal(status, 0);
});

test("the command fails on a file that does not parse, and says the scalars were not checked", () => {
  const { file, status, stderr } = lintFile("a: [\n");
  assert.match(
    stderr,
    new RegExp(
      `^${file.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&")}: not valid YAML, so its scalars cannot be checked: `,
    ),
  );
  assert.equal(status, 1);
});
