import { userInfo } from "node:os";
import { afterEach, describe, expect, it, vi } from "vitest";
import { testHarness } from "../testing/index.js";
import { run } from "./index.js";
import {
  accountHome,
  heavyRunCommand,
  type HeavySeams,
} from "./heavy-commands.js";
import type { LockRequest } from "../heavy/index.js";
import { EXIT_REFUSED, EXIT_USAGE } from "../heavy/index.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

function seamsRecording(): { seams: HeavySeams; locks: LockRequest[] } {
  const locks: LockRequest[] = [];
  const seams: HeavySeams = {
    accountHome: () => "/home/agent",
    takeLock: (request) => {
      locks.push(request);
      return Promise.resolve({ started: true, code: 0 });
    },
    canonical: (path) => path,
  };
  return { seams, locks };
}

describe("heavyRunCommand", () => {
  it("runs the words after the separator under the lock in the account's home, whatever HOME is", async () => {
    const h = testHarness({
      env: { CLAUDE_PROJECT_DIR: "/repo", HOME: "/tmp/moved" },
    });
    const { seams, locks } = seamsRecording();
    const code = await heavyRunCommand(seams).run({
      json: false,
      options: {},
      deps: h.deps,
      passthrough: ["mise", "run", "test-related", "x.spec.ts"],
    });
    expect(code).toBe(0);
    expect(locks).toEqual([
      expect.objectContaining({
        argv: ["mise", "run", "test-related", "x.spec.ts"],
        lockPath: "/home/agent/lanes/heavy.lock",
        cwd: "/work/tree",
      }),
    ]);
  });

  it("runs the command in the caller's folder under the lock, and judges it from that folder", async () => {
    const h = testHarness({ env: { CLAUDE_PROJECT_DIR: "/repo" } });
    h.deps.cwd = "/repo/tools/harness";
    const { seams, locks } = seamsRecording();
    const code = await heavyRunCommand(seams).run({
      json: false,
      options: {},
      deps: h.deps,
      passthrough: ["cp", "../x.txt", "y.txt"],
    });
    expect(code).toBe(0);
    expect(locks).toEqual([
      expect.objectContaining({ cwd: "/repo/tools/harness" }),
    ]);
  });

  it("refuses a write outside the worktree, and does not take the lock", async () => {
    const h = testHarness({ env: { CLAUDE_PROJECT_DIR: "/repo" } });
    const { seams, locks } = seamsRecording();
    const code = await heavyRunCommand(seams).run({
      json: false,
      options: {},
      deps: h.deps,
      passthrough: ["rm", "-f", "/home/agent/zz"],
    });
    expect(code).toBe(EXIT_REFUSED);
    expect(h.err()).toContain("[guard:role-worktree]");
    expect(locks).toHaveLength(0);
  });

  it("reads the account's home from the passwd entry, not from HOME", () => {
    vi.stubEnv("HOME", "/tmp/moved");
    expect(accountHome()).toBe(userInfo().homedir);
  });
});

describe("the harness heavy-run command", () => {
  it("prints its help before the separator, and exits 0", async () => {
    const h = testHarness();
    expect(await run(["harness", "heavy-run", "--help"], h.deps)).toBe(0);
    expect(h.out()).toContain("Runs the command after `--`");
  });

  it("exits 64 with the usage when no command follows the separator", async () => {
    const h = testHarness({ env: { CLAUDE_PROJECT_DIR: "/repo" } });
    expect(await run(["harness", "heavy-run", "--json", "--"], h.deps)).toBe(
      EXIT_USAGE,
    );
    expect(h.err()).toContain("No command follows `--`");
  });

  it("passes the words after the separator unparsed, so an inner --help is not read as help", async () => {
    const h = testHarness({ env: { CLAUDE_PROJECT_DIR: "/repo" } });
    expect(
      await run(
        ["harness", "heavy-run", "--", "rm", "--help", "/home/agent/zz"],
        h.deps,
      ),
    ).toBe(EXIT_REFUSED);
    expect(h.out()).toBe("");
    expect(h.err()).toContain("[guard:role-worktree]");
  });
});
