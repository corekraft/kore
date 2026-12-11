import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const packageRoot = process.cwd();
const harnessRoot = join(packageRoot, "..", "harness");

function read(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

test("kore typechecks incrementally with its own build info file, so the build still emits after dist is deleted", () => {
  const { compilerOptions } = read(join(packageRoot, "tsconfig.json"));
  const { scripts } = read(join(packageRoot, "package.json"));
  assert.equal(compilerOptions.incremental, true);
  assert.equal(compilerOptions.tsBuildInfoFile, undefined);
  assert.match(scripts.check, /--noEmit/);
  assert.match(scripts.check, /--tsBuildInfoFile node_modules\/\.cache\//);
});

test("harness typechecks incrementally with a build info file that git ignores", () => {
  const { compilerOptions } = read(join(harnessRoot, "tsconfig.json"));
  assert.equal(compilerOptions.incremental, true);
  assert.equal(compilerOptions.noEmit, true);
  assert.match(compilerOptions.tsBuildInfoFile, /^node_modules\/\.cache\//);
});
