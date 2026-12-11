import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, it } from "vitest";
import { cleanGitEnv } from "../../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const checkout = resolve(here, "../../../..");
const wrapper = resolve(checkout, ".claude/hooks/harness.sh");
const bundle = resolve(checkout, "skills/bin/harness.mjs");

const {
  CLAUDE_PROJECT_DIR: _project,
  KORE_ROOT: _root,
  ...inherited
} = cleanGitEnv();

const project = mkdtempSync(join(tmpdir(), "guard-lookup-fault-"));
afterAll(() => rmSync(project, { recursive: true, force: true }));

mkdirSync(join(project, ".claude", "guardrails.yaml"), { recursive: true });

const DESTRUCTIVE = {
  session_id: "lookup-fault",
  tool_name: "Bash",
  tool_input: { command: "k3d cluster delete kore-local" },
};

it("wrapper: a lookup that throws blocks a call a rule would block, and names the failed lookup", () => {
  const result = spawnSync(wrapper, ["hook", "guard"], {
    input: JSON.stringify(DESTRUCTIVE),
    encoding: "utf8",
    env: {
      ...inherited,
      CLAUDE_PROJECT_DIR: project,
      KORE_HARNESS_BUNDLE: bundle,
    },
  });
  assert.equal(result.status, 2, result.stderr);
  assert.match(
    result.stderr,
    /\[hook:guard\] failed: cannot read .*\.claude\/guardrails\.yaml/,
  );
  assert.doesNotMatch(result.stderr, /bundle not found/);
  assert.doesNotMatch(result.stderr, /the guard hook failed with exit/);
});
