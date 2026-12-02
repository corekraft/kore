import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import test from "node:test";

const main = new URL("../lint-comments-main.mjs", import.meta.url);

function run(args) {
  const result = spawnSync("node", [main.pathname, ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  return { status: result.status, report: JSON.parse(result.stdout) };
}

test("the whole tree has no uncovered tracked file and exits 0 in enforce", () => {
  const { status, report } = run([]);
  assert.equal(status, 0);
  assert.equal(report.mode, "enforce");
  assert.deepEqual(report.uncovered, []);
  assert.equal(report.total, 0);
});

test("given files, reports only those files", () => {
  const { status, report } = run(["ast-grep/rules/line-start-comments.mjs"]);
  assert.equal(status, 0);
  assert.deepEqual(Object.keys(report.languages), []);
  assert.deepEqual(report.uncovered, []);
});

test("a Semgrep fixture keeps its ruleid and ok annotations and has no other comment", () => {
  const files = [
    "infra/policies/semgrep/kore-node.ts",
    "infra/policies/semgrep/kore-node-listed-files.ts",
    "infra/policies/semgrep/kore-audit.ts",
  ];
  const { status, report } = run(files);
  assert.equal(status, 0);
  assert.equal(report.total, 0);
  for (const file of files) {
    assert.match(readFileSync(file, "utf8"), /^\s*\/\/ (ruleid|ok): /mu, file);
  }
});

test("a comment makes the task exit 1 in enforce", () => {
  mkdirSync(".kore", { recursive: true });
  const root = mkdtempSync(".kore/lint-comments-test-");
  try {
    const file = join(root, "commented.ts");
    writeFileSync(file, "export const a = 1; // note\n");
    const { status, report } = run([file]);
    assert.equal(status, 1);
    assert.equal(report.mode, "enforce");
    assert.equal(report.total, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
