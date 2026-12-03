import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const bundle = resolve(repo, "skills/bin/harness.mjs");

const { CLAUDE_PROJECT_DIR: _project, ...inherited } = cleanGitEnv();

it("cli: runs against the repository and exits 0 in warn mode", () => {
  const warn = spawnSync("node", [bundle, "hook", "kb-check"], {
    cwd: repo,
    encoding: "utf8",
    env: inherited,
  });
  assert.equal(warn.status, 0, warn.stderr);
  assert.match(
    warn.stdout,
    /^kb-check: (clean|\d+ findings?|\d+ stale documents?|\d+ domain warnings?)/m,
  );
}, 180_000);
