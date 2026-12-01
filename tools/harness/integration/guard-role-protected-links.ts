// Integration: the real shell parser, the real write detection and a real filesystem in a
// temporary worktree. It lives outside src/ and tests/ so neither the unit run nor the commit
// hook's related tests include it; run it with `npm --prefix tools/harness run test:integration`
// (see vitest.integration.config.ts). It proves a writer may remove or move a plain hook test
// file, which the unit spec can only prove against a mock. The writer's refusals on the guard
// files were retired with the read-only guard (#2676 G8b, #2770 option e), so none are asserted.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkProtected } from "../src/hook/index.js";

let root = "";
const bash = (command: string) =>
  checkProtected("writer", "Bash", { command }, root);

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "guard-links-"));
  const hooks = join(root, ".claude", "hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, "plain.test.mjs"), "");
  writeFileSync(join(hooks, "other.test.mjs"), "");
  mkdirSync(join(root, "scratch", "dir"), { recursive: true });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("checkProtected with a real filesystem", () => {
  it("lets a writer remove or move a plain hook test file", () => {
    expect(bash("rm .claude/hooks/plain.test.mjs")).toBeNull();
    expect(bash("rm -f .claude/hooks/other.test.mjs")).toBeNull();
    expect(
      bash(
        "git mv .claude/hooks/plain.test.mjs .claude/hooks/other.test.mjs scratch/dir",
      ),
    ).toBeNull();
    expect(bash("git mv .claude/hooks/plain.test.mjs scratch/dir")).toBeNull();
  });
});
