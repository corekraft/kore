import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const main = new URL("../lint-comments-main.mjs", import.meta.url);

function run(args) {
  const result = spawnSync("node", [main.pathname, ...args], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  return { status: result.status, report: JSON.parse(result.stdout) };
}

test("the whole tree has no uncovered tracked file and exits 0 in audit", () => {
  const { status, report } = run([]);
  assert.equal(status, 0);
  assert.equal(report.mode, "audit");
  assert.deepEqual(report.uncovered, []);
  assert.equal(typeof report.total, "number");
});

test("given files, reports only those files", () => {
  const { status, report } = run(["ast-grep/rules/line-start-comments.mjs"]);
  assert.equal(status, 0);
  assert.deepEqual(Object.keys(report.languages), []);
  assert.deepEqual(report.uncovered, []);
});

test("a Semgrep fixture keeps its ruleid and ok annotations and nothing else", () => {
  const { status, report } = run([
    "infra/policies/semgrep/kore-node.ts",
    "infra/policies/semgrep/kore-node-listed-files.ts",
    "infra/policies/semgrep/kore-audit.ts",
  ]);
  assert.equal(status, 0);
  assert.equal(report.total, 4);
  assert.deepEqual(Object.keys(report.languages), ["TypeScript"]);
  assert.deepEqual(Object.keys(report.languages.TypeScript.files), [
    "infra/policies/semgrep/kore-audit.ts",
    "infra/policies/semgrep/kore-node.ts",
  ]);
});
