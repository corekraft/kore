import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { BundleBuild } from "./bundle-build.js";

const HEAD = "aaaa111122223333444455556666777788889999";
const BASE = "bbbb111122223333444455556666777788889999";

let dir: string;
let root: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "bundle-checkout-"));
  root = join(dir, "root");
  mkdirSync(join(root, "sub"), { recursive: true });
  symlinkSync(root, join(dir, "to-root"));
  symlinkSync(join(root, "sub"), join(dir, "to-sub"));
  symlinkSync(join(dir, "loop-b"), join(dir, "loop-a"));
  symlinkSync(join(dir, "loop-a"), join(dir, "loop-b"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function runnerAnswering(top: string): { run: Runner["run"] } {
  const replies: Record<string, string> = {
    "rev-parse --show-toplevel": `${top}\n`,
    "rev-parse HEAD": `${HEAD}\n`,
    "merge-base HEAD origin/main": `${BASE}\n`,
  };
  return {
    run: vi.fn<Runner["run"]>((command, args) =>
      Promise.resolve({
        code: 0,
        stdout: command === "git" ? (replies[args.join(" ")] ?? "") : "",
        stderr: "",
      }),
    ),
  };
}

function builder(runner: { run: Runner["run"] }) {
  return new BundleBuild({
    runner,
    env: {},
    scratch: () => Promise.resolve(join(dir, "scratch")),
    discard: () => Promise.resolve(),
    stdout: () => undefined,
  });
}

describe("BundleBuild compares the real paths of the given folder and of the checkout root", () => {
  it("accepts a path that is a symlink to the checkout root, and builds from it", async () => {
    await expect(
      builder(runnerAnswering(root)).run(join(dir, "to-root")),
    ).resolves.toEqual({ head: HEAD, bundle: BASE, rules: [] });
  });

  it("refuses a path that is a symlink to a folder inside the checkout, names that path as typed, and names the root", async () => {
    const link = join(dir, "to-sub");

    await expect(builder(runnerAnswering(root)).run(link)).rejects.toThrow(
      `${link} is inside the checkout at ${root}, not its root. The build compares paths from the root, so it would miss a changed definition. Run \`harness bundle build --worktree ${root}\`.`,
    );
  });

  it("names the system error for a path whose symlinks loop, and does not call it a subfolder", async () => {
    await expect(
      builder(runnerAnswering(root)).run(join(dir, "loop-a")),
    ).rejects.toThrow("ELOOP");
  });

  it("names git's failure for a path that does not exist, and no realpath error", async () => {
    const missing = join(dir, "missing");
    const failing = {
      run: vi.fn<Runner["run"]>(() =>
        Promise.resolve({
          code: 1,
          stdout: "",
          stderr: "No such file or directory",
        }),
      ),
    };

    await expect(builder(failing).run(missing)).rejects.toThrow(
      `git rev-parse failed in ${missing}: No such file or directory. Check the worktree path and that origin/main is fetched, then rerun \`harness bundle build --worktree ${missing}\`.`,
    );
  });
});
