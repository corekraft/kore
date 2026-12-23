import { spawn, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { canonicalPath, takeHeavyLock } from "../../src/heavy/heavy-lock.js";
import { EXIT_NOT_RUN, HELD_MARK } from "../../src/heavy/heavy-run-rules.js";

let dir = "";
let holder: ChildProcess | undefined;

function releaseHolder(): void {
  if (holder?.pid !== undefined) {
    process.kill(-holder.pid, "SIGKILL");
  }
  holder = undefined;
}

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "heavy-lock-")));
});

afterEach(() => {
  releaseHolder();
  rmSync(dir, { recursive: true, force: true });
});

const request = (argv: string[], waitSeconds = 5) => ({
  argv,
  lockPath: join(dir, "lanes", "heavy.lock"),
  waitSeconds,
  cwd: dir,
  env: { ...process.env, [HELD_MARK]: "1" },
});

async function holdLock(lockPath: string): Promise<void> {
  mkdirSync(dirname(lockPath), { recursive: true });
  const ready = join(dir, "ready");
  holder = spawn(
    "flock",
    ["-x", lockPath, "sh", "-c", `touch ${ready}; sleep 60`],
    { stdio: "ignore", detached: true },
  );
  for (let tries = 0; tries < 200 && !existsSync(ready); tries++) {
    await new Promise((done) => setTimeout(done, 20));
  }
  expect(existsSync(ready)).toBe(true);
}

describe("takeHeavyLock", () => {
  it("runs the command under the lock and passes its exit code on", async () => {
    const outcome = await takeHeavyLock(request(["sh", "-c", "exit 4"]));
    expect(outcome).toEqual({ started: true, code: 4 });
    expect(existsSync(join(dir, "lanes", "heavy.lock"))).toBe(true);
  });

  it("counts a command that exits 75 as run, not as a wait that ended", async () => {
    const outcome = await takeHeavyLock(request(["sh", "-c", "exit 75"]));
    expect(outcome).toEqual({ started: true, code: EXIT_NOT_RUN });
  });

  it("reports not started when another holder keeps the lock past the wait", async () => {
    const lockPath = join(dir, "lanes", "heavy.lock");
    await holdLock(lockPath);
    const outcome = await takeHeavyLock(request(["true"], 1));
    expect(outcome).toEqual({
      started: false,
      reason: "the wait for the heavy lock ended after 1 seconds",
    });
  });

  it("waits for a holder that releases the lock in time, then runs", async () => {
    const lockPath = join(dir, "lanes", "heavy.lock");
    await holdLock(lockPath);
    const release = setTimeout(releaseHolder, 300);
    const outcome = await takeHeavyLock(request(["sh", "-c", "exit 0"], 10));
    clearTimeout(release);
    expect(outcome).toEqual({ started: true, code: 0 });
  });
});

describe("canonicalPath", () => {
  it("follows a link in the folders above a file that does not exist yet", () => {
    const real = join(dir, "real");
    const link = join(dir, "link");
    mkdirSync(real);
    symlinkSync(real, link);
    expect(canonicalPath(join(link, "heavy.lock"))).toBe(
      join(real, "heavy.lock"),
    );
  });
});
