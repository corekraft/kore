import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function job(name: string): Promise<string> {
  const text = await readFile(
    join(await findRoot(), ".github/workflows/release.yaml"),
    "utf8",
  );
  const start = text.indexOf(`\n  ${name}:\n`);
  assert.ok(start >= 0, `job ${name} exists`);
  const rest = text.slice(start + 1);
  const next = /\n  (?:[a-z-]+:\n|# )/.exec(rest.slice(1));
  return next ? rest.slice(0, next.index + 1) : rest;
}

test("the charts jobs skip mise auto-install and write each step time to the job summary", async () => {
  for (const name of ["charts", "charts-main"]) {
    const block = await job(name);
    assert.match(block, /MISE_EXEC_AUTO_INSTALL: "false"/, name);
    for (const label of [
      "login",
      "package and publish charts",
      "write lock",
      "charts job",
    ]) {
      assert.match(
        block,
        new RegExp(`note-step-time\\.sh "${label}"`),
        `${name} ${label}`,
      );
    }
    assert.match(block, /Record the job start time/, name);
  }
  const note = await readFile(
    join(await findRoot(), ".github/scripts/note-step-time.sh"),
    "utf8",
  );
  assert.match(note, /GITHUB_STEP_SUMMARY/);
  assert.match(note, /printf '%s: %ss\\n'/);
});
