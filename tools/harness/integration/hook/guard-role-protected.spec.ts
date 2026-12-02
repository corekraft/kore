import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bash,
  setUp,
  tearDown,
  write,
} from "./guard-role-protected-support.js";

beforeAll(setUp);
afterAll(tearDown);

describe("protected guard: hook test files a writer may change", () => {
  it.each([
    "/repo/.claude/hooks/guard-role.test.mjs",
    ".claude/hooks/guard-role.test.mjs",
  ])("allows the writer to create and edit the hook test %s", (file) => {
    expect(write(file)).toBeNull();
  });

  it.each([
    "git mv .claude/hooks/a.test.mjs tools/harness/integration/a.test.mjs",
    "git mv .claude/hooks/a.test.mjs tools/harness/integration/",
    "git mv .claude/hooks/a.test.mjs .claude/hooks/b.test.mjs /repo/tools/harness/integration",
    "git rm .claude/hooks/a.test.mjs .claude/hooks/b.test.mjs",
    "rm .claude/hooks/a.test.mjs",
    "rm -f .claude/hooks/a.test.mjs /repo/.claude/hooks/b.test.mjs",
  ])("allows Bash to move or remove a hook test alone: %s", (command) => {
    expect(bash(command)).toBeNull();
  });
});

describe("protected guard: a plain hook test beside a folder and a link named like one", () => {
  it("allows the writer to remove a plain hook test", () => {
    expect(bash("rm .claude/hooks/y.test.mjs")).toBeNull();
  });
});
