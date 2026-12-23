import { describe, expect, it } from "vitest";
import {
  runUnderLock,
  type HeavyRunDeps,
  type LockRequest,
} from "./heavy-run.js";

const root =
  "/home/agent/development/corekraft/kore/.claude/worktrees/heavy-command";

function fakes() {
  const stderr: string[] = [];
  const locks: LockRequest[] = [];
  const deps: HeavyRunDeps = {
    env: {},
    root,
    cwd: root,
    lockFolder: "/home/agent/lanes",
    judge: () => Promise.resolve({ action: "allow", message: "" }),
    canonical: (path: string) => path,
    takeLock: (request: LockRequest) => {
      locks.push(request);
      return Promise.resolve({ started: true, code: 0 });
    },
    stderr: (text: string) => stderr.push(text),
  };
  return { deps, stderr, locks };
}

describe("runUnderLock lets the normal forms through with the real rules", () => {
  it("runs a mise task that names test files, with no refusal or warning", async () => {
    const { deps, stderr, locks } = fakes();
    const code = await runUnderLock(
      ["mise", "run", "test-related", "src/heavy/heavy-run.spec.ts"],
      deps,
    );
    expect(code).toBe(0);
    expect(stderr).toEqual([]);
    expect(locks).toHaveLength(1);
  });

  it("runs npm test, with no refusal or warning", async () => {
    const { deps, stderr, locks } = fakes();
    expect(await runUnderLock(["npm", "test"], deps)).toBe(0);
    expect(stderr).toEqual([]);
    expect(locks).toHaveLength(1);
  });

  it("runs the evidence command of the harness, with no refusal or warning", async () => {
    const { deps, stderr, locks } = fakes();
    const code = await runUnderLock(
      ["node", "skills/bin/harness.mjs", "pr", "evidence", "8818"],
      deps,
    );
    expect(code).toBe(0);
    expect(stderr).toEqual([]);
    expect(locks).toHaveLength(1);
  });
});
