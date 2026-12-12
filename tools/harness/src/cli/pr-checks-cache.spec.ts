import { beforeEach, describe, expect, it, vi } from "vitest";
import { pollAttemptPath } from "../ledger/index.js";
import { mainRoot } from "../runtime/index.js";
import { settle, type ChecksReport } from "./pr-checks.js";
import {
  CACHE_MAX_AGE_MS,
  checksReader,
  readCachedChecks,
} from "./pr-checks-cache.js";
import { readCacheOn } from "./read-cache-flag.js";

vi.mock("../runtime/main-root.js", () => ({ mainRoot: vi.fn() }));
vi.mock("./read-cache-flag.js", () => ({ readCacheOn: vi.fn() }));
vi.mock("./pr-checks.js", () => ({ settle: vi.fn() }));
vi.mock("../ledger/index.js", () => ({
  pollAttemptPath: vi.fn(),
  readCachePath: (root: string) => `${root}/.kore/state/cache.json`,
}));

const NOW = Date.parse("2026-01-02T03:00:00.000Z");
const PATH = "/main/.kore/state/cache.json";
const URL = "https://github.com/corekraft/kore/actions/runs/1";
const CHECK = { name: "check", outcome: "pass", url: URL };

const report = (state: ChecksReport["state"]): ChecksReport => ({
  state,
  checks: [],
  failed: [],
  pending: [],
});

const readAt = (msBefore: number) => new Date(NOW - msBefore).toISOString();

function cacheText(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    polledAt: readAt(5_000),
    repo: "corekraft/kore",
    pulls: [{ number: 7, head: "abc123", checkRuns: [CHECK] }],
    readyIssues: [],
    ...overrides,
  });
}

function filesOf(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial));
  return {
    exists: vi.fn(async (path: string) => files.has(path)),
    readFile: vi.fn(async (path: string) => files.get(path) ?? ""),
  };
}

const clock = () => ({ now: () => new Date(NOW), sleep: vi.fn() });

const target = { path: PATH, repo: "corekraft/kore", pr: 7 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(pollAttemptPath).mockImplementation(
    (path) => `${path}.last-request`,
  );
  vi.mocked(settle).mockReturnValue(report("green"));
});

describe("the reader serves the checks a fresh cache holds for the pull request", () => {
  it("settles the pull request's check runs from the cache", async () => {
    const fs = filesOf({ [PATH]: cacheText() });

    const got = await readCachedChecks({ fs, clock: clock() }, target);

    expect(got).toEqual({ ok: true, report: report("green"), head: "abc123" });
    expect(settle).toHaveBeenCalledWith([CHECK]);
  });

  it("keeps a read fresh up to the maximum age, and stale one millisecond after it", async () => {
    const at = (msBefore: number) =>
      readCachedChecks(
        {
          fs: filesOf({ [PATH]: cacheText({ polledAt: readAt(msBefore) }) }),
          clock: clock(),
        },
        target,
      );

    expect((await at(CACHE_MAX_AGE_MS)).ok).toBe(true);
    expect((await at(CACHE_MAX_AGE_MS + 1)).ok).toBe(false);
  });

  it("serves a read that came after the last poll attempt", async () => {
    const fs = filesOf({
      [PATH]: cacheText(),
      [`${PATH}.last-request`]: readAt(9_000),
    });

    const got = await readCachedChecks({ fs, clock: clock() }, target);

    expect(got.ok).toBe(true);
  });
});

describe("the reader refuses a poll it cannot trust, so the wait reads GitHub directly", () => {
  it("refuses a poll attempt stamp it cannot read, so a failed poll is never trusted", async () => {
    const fs = filesOf({
      [PATH]: cacheText(),
      [`${PATH}.last-request`]: "not a time",
    });

    expect(await readCachedChecks({ fs, clock: clock() }, target)).toEqual({
      ok: false,
      warning: expect.stringMatching(/harness ledger poll-read-cache/),
    });
  });

  it("refuses a read that a failed poll followed, so an old check result is never current", async () => {
    const fs = filesOf({
      [PATH]: cacheText(),
      [`${PATH}.last-request`]: readAt(-1_000),
    });

    expect(await readCachedChecks({ fs, clock: clock() }, target)).toEqual({
      ok: false,
      warning: expect.stringMatching(
        /poll of GitHub started .* gh auth status/,
      ),
    });
  });
});

describe("the reader refuses a cache it cannot trust, so the wait reads GitHub directly", () => {
  it("treats a cache with no read time, an unreadable one or a future read time as stale", async () => {
    const texts = [
      cacheText({ polledAt: undefined }),
      "{ not json",
      cacheText({ polledAt: readAt(-60_000) }),
    ];
    for (const text of texts) {
      const got = await readCachedChecks(
        { fs: filesOf({ [PATH]: text }), clock: clock() },
        target,
      );
      expect(got).toEqual({
        ok: false,
        warning: expect.stringMatching(/read GitHub directly/),
      });
    }
  });

  it("refuses a cache whose pull requests carry no check runs", async () => {
    const fs = filesOf({
      [PATH]: cacheText({ pulls: [{ number: 7, head: "abc123" }] }),
    });

    expect(await readCachedChecks({ fs, clock: clock() }, target)).toEqual({
      ok: false,
      warning: expect.stringMatching(/cannot be read, so pr checks/),
    });
  });

  it("refuses when there is no cache file, and names the command that writes it", async () => {
    expect(
      await readCachedChecks({ fs: filesOf({}), clock: clock() }, target),
    ).toEqual({
      ok: false,
      warning: expect.stringMatching(/harness ledger poll-read-cache/),
    });
  });

  it("refuses a cache written for another repository", async () => {
    const fs = filesOf({ [PATH]: cacheText({ repo: "corekraft/other" }) });

    expect(await readCachedChecks({ fs, clock: clock() }, target)).toEqual({
      ok: false,
      warning: expect.stringMatching(
        /holds corekraft\/other, not corekraft\/kore/,
      ),
    });
  });

  it("refuses a pull request the cache does not list", async () => {
    const fs = filesOf({ [PATH]: cacheText() });

    expect(
      await readCachedChecks({ fs, clock: clock() }, { ...target, pr: 8 }),
    ).toEqual({
      ok: false,
      warning: expect.stringMatching(
        /This pull request is not among the open pull requests.*harness ledger poll-read-cache/,
      ),
    });
  });
});

function readerDeps(initial: Record<string, string>, flag: boolean) {
  const fs = filesOf(initial);
  const stderr = vi.fn<(text: string) => void>();
  vi.mocked(mainRoot).mockResolvedValue("/main");
  vi.mocked(readCacheOn).mockResolvedValue(flag);
  return {
    fs,
    stderr,
    deps: {
      fs,
      clock: clock(),
      stderr,
      root: () => Promise.resolve("/repo"),
      env: {},
      cwd: "/repo",
      runner: { run: vi.fn() },
    } as unknown as Parameters<typeof checksReader>[0],
  };
}

describe("checksReader reads the cache only while github-read-cache is on", () => {
  it("reads GitHub directly, and never the file, while the flag is off", async () => {
    const { fs, deps } = readerDeps({ [PATH]: cacheText() }, false);
    const direct = vi.fn().mockResolvedValue(report("red"));

    const read = await checksReader(deps, {
      repo: "corekraft/kore",
      pr: 7,
      head: undefined,
      direct,
    });

    expect(await read()).toEqual(report("red"));
    expect(direct).toHaveBeenCalledOnce();
    expect(fs.exists).not.toHaveBeenCalled();
  });

  it("serves a fresh pending result from the cache, with no GitHub read", async () => {
    vi.mocked(settle).mockReturnValue(report("pending"));
    const { deps } = readerDeps({ [PATH]: cacheText() }, true);
    const direct = vi.fn();

    const read = await checksReader(deps, {
      repo: "corekraft/kore",
      pr: 7,
      head: undefined,
      direct,
    });

    expect(await read()).toEqual(report("pending"));
    expect(direct).not.toHaveBeenCalled();
  });

  it("asks the flag reader for the flag the target names", async () => {
    const { fs, deps } = readerDeps({ [PATH]: cacheText() }, false);

    await checksReader(deps, {
      repo: "corekraft/kore",
      pr: 7,
      head: undefined,
      flag: "some-other-flag",
      direct: vi.fn(),
    });

    expect(readCacheOn).toHaveBeenCalledWith(fs, "/main", "some-other-flag");
  });

  it("lets a flag that cannot be read fail the read, so pr checks fails with its error", async () => {
    const { deps } = readerDeps({ [PATH]: cacheText() }, false);
    const error = new Error("the local overlay cannot be read");
    vi.mocked(readCacheOn).mockRejectedValue(error);

    await expect(
      checksReader(deps, {
        repo: "corekraft/kore",
        pr: 7,
        head: undefined,
        direct: vi.fn(),
      }),
    ).rejects.toBe(error);
  });
});

describe("checksReader confirms a cached result with GitHub before it reports it", () => {
  it("reads GitHub once before it reports a cached green result, and reports what that read says", async () => {
    const { deps } = readerDeps({ [PATH]: cacheText() }, true);
    const direct = vi.fn().mockResolvedValue(report("red"));

    const read = await checksReader(deps, {
      repo: "corekraft/kore",
      pr: 7,
      head: undefined,
      direct,
    });

    expect(await read()).toEqual(report("red"));
    expect(direct).toHaveBeenCalledOnce();
  });

  it("reads GitHub directly, with a warning, when the cached head is not the expected head", async () => {
    vi.mocked(settle).mockReturnValue(report("pending"));
    const { deps, stderr } = readerDeps({ [PATH]: cacheText() }, true);
    const direct = vi.fn().mockResolvedValue(report("pending"));

    const read = await checksReader(deps, {
      repo: "corekraft/kore",
      pr: 7,
      head: "def456",
      direct,
    });

    await read();
    expect(direct).toHaveBeenCalledOnce();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringMatching(/abc123.*def456/),
    );
  });

  it("serves the cached result for a short --head that starts the cached head", async () => {
    vi.mocked(settle).mockReturnValue(report("pending"));
    const { deps } = readerDeps({ [PATH]: cacheText() }, true);
    const direct = vi.fn();

    const read = await checksReader(deps, {
      repo: "corekraft/kore",
      pr: 7,
      head: "abc",
      direct,
    });

    expect(await read()).toEqual(report("pending"));
    expect(direct).not.toHaveBeenCalled();
  });

  it("warns once however many waits fall back to a direct read", async () => {
    const { deps, stderr } = readerDeps(
      { [PATH]: cacheText({ polledAt: readAt(CACHE_MAX_AGE_MS + 1_000) }) },
      true,
    );
    const direct = vi.fn().mockResolvedValue(report("pending"));

    const read = await checksReader(deps, {
      repo: "corekraft/kore",
      pr: 7,
      head: undefined,
      direct,
    });
    await read();
    await read();
    await read();

    expect(direct).toHaveBeenCalledTimes(3);
    expect(stderr).toHaveBeenCalledOnce();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringMatching(/^warning: .*read GitHub directly/),
    );
  });
});
