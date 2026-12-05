import { describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";
import { ProofError } from "./error.js";
import { fetchLocks, locksAt, releaseLocks } from "./offline-render.js";

const ROOT = "/repo";
const KORE = "/repo/tools/kore/dist/src/cli/cli.js";
const MAIN = "fedcba9876543210fedcba9876543210fedcba98";
const LOCKS = locksAt("/repo/.kore/rehearsal", "flag-x", MAIN);
const OK: RunResult = { stdout: "", stderr: "", code: 0 };

function failed(stderr: string): RunResult {
  return { stdout: "", stderr, code: 1 };
}

function arrange(
  outcomes: { chart?: RunResult; template?: RunResult } = {},
  onDisk: readonly string[] = [LOCKS.chart, LOCKS.template],
) {
  const run = vi.fn<Runner["run"]>((command) => {
    if (command === "node") {
      return Promise.resolve(outcomes.chart ?? OK);
    }
    if (command === "gh") {
      return Promise.resolve(outcomes.template ?? OK);
    }
    return Promise.resolve(OK);
  });
  const exists = vi.fn<FileSystem["exists"]>((path) =>
    Promise.resolve(onDisk.includes(path)),
  );
  return { runner: { run }, fs: { exists }, run };
}

describe("locksAt", () => {
  it("names one directory for a flag and a main commit, with the chart and template locks inside it", () => {
    expect(LOCKS.dir).toBe("/repo/.kore/rehearsal/flag-x-locks-fedcba987654");
    expect(LOCKS.chart).toBe(
      "/repo/.kore/rehearsal/flag-x-locks-fedcba987654/platform-charts.lock.json",
    );
    expect(LOCKS.template).toBe(
      "/repo/.kore/rehearsal/flag-x-locks-fedcba987654/template-images.lock.json",
    );
  });

  it("names a different directory for each flag, so two rehearsals in one checkout never remove each other's locks", () => {
    expect(locksAt("/repo/.kore/rehearsal", "flag-a", MAIN).dir).not.toBe(
      locksAt("/repo/.kore/rehearsal", "flag-b", MAIN).dir,
    );
  });
});

describe("fetchLocks: where the two locks come from", () => {
  it("fetches the main chart lock with kore local fetch-lock, at main, into the lock directory", async () => {
    const { runner, fs, run } = arrange();
    await fetchLocks(
      { runner, fs },
      { root: ROOT, kore: KORE, main: MAIN, locks: LOCKS },
    );

    expect(run).toHaveBeenCalledWith(
      "node",
      [KORE, "local", "fetch-lock", "--output", LOCKS.chart, "--commit", MAIN],
      { cwd: ROOT },
    );
  });

  it("fetches the latest release's template lock with gh release download into the same directory", async () => {
    const { runner, fs, run } = arrange();
    await fetchLocks(
      { runner, fs },
      { root: ROOT, kore: KORE, main: MAIN, locks: LOCKS },
    );

    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "release",
        "download",
        "--pattern",
        "template-images.lock.json",
        "--dir",
        LOCKS.dir,
      ],
      { cwd: ROOT },
    );
  });

  it("starts from an empty lock directory, so a stale lock from an earlier run is never used", async () => {
    const { runner, fs, run } = arrange();
    await fetchLocks(
      { runner, fs },
      { root: ROOT, kore: KORE, main: MAIN, locks: LOCKS },
    );

    expect(run).toHaveBeenNthCalledWith(1, "rm", ["-rf", LOCKS.dir]);
    expect(run).toHaveBeenNthCalledWith(2, "mkdir", ["-p", LOCKS.dir]);
  });
});

describe("fetchLocks: a lock that cannot be obtained", () => {
  it("refuses a chart lock that kore cannot fetch, naming the lock and the command that supplies it, and fetches no template", async () => {
    const { runner, fs, run } = arrange({
      chart: failed("error: main chart lock: no charts-main artifact\n"),
    });
    const attempt = fetchLocks(
      { runner, fs },
      { root: ROOT, kore: KORE, main: MAIN, locks: LOCKS },
    );

    await expect(attempt).rejects.toBeInstanceOf(ProofError);
    await expect(attempt).rejects.toThrow(/platform-charts\.lock\.json/);
    await expect(attempt).rejects.toThrow(
      `kore local fetch-lock --commit ${MAIN}`,
    );
    await expect(attempt).rejects.toThrow(/fix the cause it names/);
    await expect(attempt).rejects.toThrow(/no charts-main artifact/);
    expect(run).not.toHaveBeenCalledWith(
      "gh",
      expect.anything(),
      expect.anything(),
    );
  });

  it("refuses a template lock that gh cannot download, naming the lock and the gh command that supplies it", async () => {
    const { runner, fs } = arrange({
      template: failed("no assets match the file pattern\n"),
    });
    const attempt = fetchLocks(
      { runner, fs },
      { root: ROOT, kore: KORE, main: MAIN, locks: LOCKS },
    );

    await expect(attempt).rejects.toThrow(/template-images\.lock\.json/);
    await expect(attempt).rejects.toThrow(
      "gh release download --pattern template-images.lock.json",
    );
    await expect(attempt).rejects.toThrow(/fix the cause it names/);
  });

  it("refuses a lock the command reports as fetched but that is not on disk", async () => {
    const { runner, fs } = arrange({}, [LOCKS.template]);
    const attempt = fetchLocks(
      { runner, fs },
      { root: ROOT, kore: KORE, main: MAIN, locks: LOCKS },
    );

    await expect(attempt).rejects.toThrow(/platform-charts\.lock\.json/);
  });
});

describe("releaseLocks", () => {
  it("removes the lock directory it fetched into", async () => {
    const { runner, run } = arrange();
    await releaseLocks({ runner }, LOCKS);

    expect(run).toHaveBeenCalledWith("rm", ["-rf", LOCKS.dir]);
  });
});
