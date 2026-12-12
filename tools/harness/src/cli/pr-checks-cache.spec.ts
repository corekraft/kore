import { beforeEach, describe, expect, it, vi } from "vitest";
import { pollAttemptPath } from "../ledger/index.js";
import { settle, type ChecksReport } from "./pr-checks.js";
import { CACHE_MAX_AGE_MS, readCachedChecks } from "./pr-checks-cache.js";

vi.mock("./pr-checks.js", () => ({ settle: vi.fn() }));
vi.mock("../ledger/index.js", () => ({ pollAttemptPath: vi.fn() }));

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
