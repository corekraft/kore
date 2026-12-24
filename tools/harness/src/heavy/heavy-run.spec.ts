import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RUNNER_MODES,
  runUnderLock,
  type HeavyRunDeps,
  type LockRequest,
  type RunnerModes,
} from "./heavy-run.js";
import {
  EXIT_NOT_RUN,
  EXIT_REFUSED,
  EXIT_USAGE,
  HELD_MARK,
  HEAVY_LOCK_WAIT_SECONDS,
  expansionRefusal,
  joinWords,
  wrapperRefusal,
} from "./heavy-run-rules.js";

vi.mock("./heavy-run-rules.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./heavy-run-rules.js")>()),
  wrapperRefusal: vi.fn(),
  expansionRefusal: vi.fn(),
  joinWords: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(wrapperRefusal).mockReturnValue(undefined);
  vi.mocked(expansionRefusal).mockReturnValue(undefined);
  vi.mocked(joinWords).mockImplementation((words) => words.join(" "));
});

const root =
  "/home/agent/development/corekraft/kore/.claude/worktrees/heavy-command";
const lockFolder = "/home/agent/lanes";

function fakes(overrides: Partial<HeavyRunDeps> = {}) {
  const stderr: string[] = [];
  const locks: LockRequest[] = [];
  const judged: string[] = [];
  const deps: HeavyRunDeps = {
    env: {},
    root,
    cwd: root,
    lockFolder,
    judge: (command: string) => {
      judged.push(command);
      return Promise.resolve({ action: "allow", message: "" });
    },
    canonical: (path: string) => path,
    takeLock: (request: LockRequest) => {
      locks.push(request);
      return Promise.resolve({ started: true, code: 0 });
    },
    stderr: (text: string) => stderr.push(text),
    ...overrides,
  };
  return { deps, stderr, locks, judged };
}

describe("runUnderLock", () => {
  it("prints the usage and exits 64 when no command follows the separator", async () => {
    const { deps, stderr, locks } = fakes();
    expect(await runUnderLock([], deps)).toBe(EXIT_USAGE);
    expect(stderr.join("")).toMatch(
      /Run `harness harness heavy-run -- <command>/,
    );
    expect(locks).toHaveLength(0);
  });

  it("refuses a run nested in a heavy run, since the lock is already held", async () => {
    const { deps, stderr, locks } = fakes({ env: { [HELD_MARK]: "1" } });
    expect(await runUnderLock(["npm", "test"], deps)).toBe(EXIT_REFUSED);
    expect(stderr.join("")).toMatch(/already runs under the heavy lock/);
    expect(locks).toHaveLength(0);
  });
});

describe("runUnderLock with a shell wrapper or an expansion", () => {
  it("refuses a shell wrapper before it waits for the lock when its mode is enforce", async () => {
    vi.mocked(wrapperRefusal).mockReturnValue("the wrapper is refused");
    const { deps, stderr, locks } = fakes({
      modes: { ...RUNNER_MODES, wrapper: "enforce" },
    });
    expect(await runUnderLock(["bash", "-c", "rm -f x"], deps)).toBe(
      EXIT_REFUSED,
    );
    expect(stderr.join("")).toContain("the wrapper is refused");
    expect(locks).toHaveLength(0);
  });

  it("warns about a shell wrapper in audit and still runs the command under the lock", async () => {
    vi.mocked(wrapperRefusal).mockReturnValue("the wrapper is refused");
    const { deps, stderr, locks } = fakes();
    expect(await runUnderLock(["bash", "-c", "rm -f x"], deps)).toBe(0);
    expect(stderr.join("")).toContain(
      "[heavy-run:audit runner wrapper] the wrapper is refused",
    );
    expect(locks).toHaveLength(1);
  });

  it("keeps the expansion check in audit even when a mode asks for enforce", async () => {
    vi.mocked(expansionRefusal).mockReturnValue("the word is expanded");
    const { deps, stderr, locks } = fakes({
      modes: { ...RUNNER_MODES, expansion: "enforce" } as RunnerModes,
    });
    expect(await runUnderLock(["rm", "$TARGET"], deps)).toBe(0);
    expect(stderr.join("")).toContain("[heavy-run:audit runner expansion]");
    expect(locks).toHaveLength(1);
  });
});

describe("runUnderLock with an expansion or an audit record", () => {
  it("warns about an expansion in audit without writing the word into the record", async () => {
    vi.mocked(expansionRefusal).mockReturnValue(
      "`s3cret-word` has a shell expansion",
    );
    const { deps, stderr, locks } = fakes();
    expect(await runUnderLock(["rm", "s3cret-word"], deps)).toBe(0);
    expect(stderr.join("")).toMatch(
      /\[heavy-run:audit runner expansion\] .*shell expansion/,
    );
    expect(stderr.join("")).not.toContain("s3cret-word");
    expect(locks).toHaveLength(1);
  });

  it("writes no argument of a shell wrapper into the audit record", async () => {
    vi.mocked(wrapperRefusal).mockReturnValue("bash runs another program");
    const { deps, stderr } = fakes();
    await runUnderLock(["bash", "-c", "echo s3cret-token"], deps);
    expect(stderr.join("")).not.toContain("s3cret-token");
  });
});

describe("runUnderLock with a nested run or a named lock folder", () => {
  it("refuses a run nested in a heavy run when its mode is enforce", async () => {
    const { deps, locks } = fakes({
      env: { [HELD_MARK]: "1" },
      modes: { ...RUNNER_MODES, nestedRun: "enforce" },
    });
    expect(await runUnderLock(["npm", "test"], deps)).toBe(EXIT_REFUSED);
    expect(locks).toHaveLength(0);
  });

  it("warns about a nested run in audit and then asks for the lock", async () => {
    const { deps, stderr, locks } = fakes({
      env: { [HELD_MARK]: "1" },
      modes: { ...RUNNER_MODES, nestedRun: "audit" },
    });
    await runUnderLock(["npm", "test"], deps);
    expect(stderr.join("")).toMatch(
      /\[heavy-run:audit runner nested\] .*heavy lock/,
    );
    expect(locks).toHaveLength(1);
  });

  it("warns about a named lock folder in audit without writing the path into the record", async () => {
    const { deps, stderr, locks } = fakes({
      canonical: (path) =>
        path === `${root}/link/heavy.lock` ? `${lockFolder}/heavy.lock` : path,
      modes: { ...RUNNER_MODES, lockFolder: "audit" },
    });
    expect(await runUnderLock(["unlink", "link/heavy.lock"], deps)).toBe(0);
    expect(stderr.join("")).toMatch(
      /\[heavy-run:audit runner lock folder\] .*heavy lock folder/,
    );
    expect(stderr.join("")).not.toContain("link/heavy.lock");
    expect(locks).toHaveLength(1);
  });

  it("refuses a word that names the lock folder, even through a link", async () => {
    const { deps, stderr, locks } = fakes({
      canonical: (path) =>
        path === `${root}/link/heavy.lock` ? `${lockFolder}/heavy.lock` : path,
    });
    expect(await runUnderLock(["unlink", "link/heavy.lock"], deps)).toBe(
      EXIT_REFUSED,
    );
    expect(stderr.join("")).toMatch(/names the heavy lock folder/);
    expect(locks).toHaveLength(0);
  });
});

describe("runUnderLock after the checks pass", () => {
  it("refuses a command the guard blocks, before it waits for the lock", async () => {
    const { deps, stderr, locks, judged } = fakes({
      judge: (command) => {
        judged.push(command);
        return Promise.resolve({
          action: "block",
          message: "[guard:role-worktree] reaches outside this worktree",
        });
      },
    });
    expect(await runUnderLock(["rm", "-f", "/home/agent/zz"], deps)).toBe(
      EXIT_REFUSED,
    );
    expect(judged).toEqual(["rm -f /home/agent/zz"]);
    expect(stderr.join("")).toMatch(/\[guard:role-worktree\]/);
    expect(locks).toHaveLength(0);
  });

  it("prints a guard warning and still runs the command", async () => {
    const { deps, stderr, locks } = fakes({
      judge: () =>
        Promise.resolve({
          action: "warn",
          message: "[guard:equals-word] note",
        }),
    });
    expect(await runUnderLock(["make"], deps)).toBe(0);
    expect(stderr.join("")).toMatch(/\[guard:equals-word\] note/);
    expect(locks).toHaveLength(1);
  });

  it("runs the command under the lock file in the lock folder and passes its exit code on", async () => {
    const { deps, locks } = fakes({
      takeLock: (request) => {
        locks.push(request);
        return Promise.resolve({ started: true, code: 3 });
      },
    });
    expect(await runUnderLock(["make", "test"], deps)).toBe(3);
    expect(locks).toEqual([
      expect.objectContaining({
        argv: ["make", "test"],
        lockPath: `${lockFolder}/heavy.lock`,
        waitSeconds: HEAVY_LOCK_WAIT_SECONDS,
        cwd: root,
        env: expect.objectContaining({ [HELD_MARK]: "1" }),
      }),
    ]);
  });

  it("exits 75 and says not run when the wait for the lock ends", async () => {
    const { deps, stderr } = fakes({
      takeLock: () =>
        Promise.resolve({
          started: false,
          reason: "the wait for the heavy lock ended after 3600 seconds",
        }),
    });
    expect(await runUnderLock(["make"], deps)).toBe(EXIT_NOT_RUN);
    expect(stderr.join("")).toMatch(
      /^Not run: the wait for the heavy lock ended/,
    );
  });
});

describe("runUnderLock runs in the caller's folder", () => {
  it("runs the command in the caller's folder, which the judgement reads too", async () => {
    const folder = `${root}/tools/harness`;
    const { deps, locks } = fakes({
      cwd: folder,
      takeLock: (request) => {
        locks.push(request);
        return Promise.resolve({ started: true, code: 0 });
      },
    });
    await runUnderLock(["make", "test"], deps);
    expect(locks).toEqual([expect.objectContaining({ cwd: folder })]);
  });
});

describe("runUnderLock checks the lock folder from the caller's folder", () => {
  it("refuses a relative path that names the lock folder from a subfolder", async () => {
    const { deps, stderr, locks } = fakes({
      cwd: `${root}/tools/harness`,
      lockFolder: `${root}/lanes`,
    });

    expect(
      await runUnderLock(["cp", "../../lanes/heavy.lock", "x"], deps),
    ).toBe(EXIT_REFUSED);
    expect(stderr.join("")).toContain("names the heavy lock folder");
    expect(locks).toEqual([]);
  });
});
