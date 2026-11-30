import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRunner } from "./ledger-support.js";
import {
  REPO,
  REVERT_COMMITS,
  SINCE,
  T,
  defaultRuns,
} from "./github-runs-support.js";
import { pages } from "./github-gh.js";
import { fromStretch } from "./github-runs.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  asRecord: vi.fn(),
  count: vi.fn(),
  json: vi.fn(),
  pages: vi.fn(),
  when: vi.fn(),
}));

/** The ids a stretch from `since` returned, or its message. */
async function ids(since = SINCE, until?: string) {
  const got = await fromStretch(fakeRunner(), REPO, {
    have: new Set(),
    since,
    ...(until === undefined ? {} : { until }),
  });
  return typeof got === "string" ? got : got.map((e) => String(e.id));
}

beforeEach(defaultRuns);

describe("fromStretch: reverts on main", () => {
  it("returns a commit that reverts another, by its subject or its body", async () => {
    vi.mocked(pages).mockResolvedValue(REVERT_COMMITS);
    expect(await ids()).toEqual([
      "github:main.revert:abc1234",
      "github:main.revert:def5678",
    ]);
    expect(vi.mocked(pages).mock.calls[0]?.[2]).toBe(
      "repos/corekraft/kore/commits?sha=main&since=2026-01-01T03:00:00Z",
    );
  });

  it("catches up an 8-day stretch of 450 commits: it asks GitHub for the commits since its start and returns every revert in it", async () => {
    const reverts = ["a000001", "a000150", "a000300", "a000449"];
    const commits = Array.from({ length: 450 }, (_, i) => {
      const sha = `a${String(i).padStart(6, "0")}`;
      return {
        sha,
        commit: {
          message: reverts.includes(sha) ? 'Revert "x"' : "feat: y",
          committer: {
            date: new Date(Date.parse("2026-11-29T00:00:00Z") - i * 1_500_000)
              .toISOString()
              .replace(".000Z", "Z"),
          },
        },
      };
    });
    vi.mocked(pages).mockResolvedValue(commits);
    const got = await ids("2026-11-21T07:40:08Z");
    expect(vi.mocked(pages).mock.calls[0]?.slice(1)).toEqual([
      "api commits",
      "repos/corekraft/kore/commits?sha=main&since=2026-11-21T07:40:08Z",
      "2026-11-21T07:40:08Z",
    ]);
    expect(
      Array.isArray(got) && got.sort((a, b) => a.localeCompare(b)),
    ).toEqual(reverts.map((sha) => `github:main.revert:${sha}`));
  });

  it("bounds a closed day of a catch-up with until (#2517)", async () => {
    await ids("2026-02-09T00:00:00Z", "2026-02-10T00:00:00Z");
    expect(vi.mocked(pages).mock.calls[0]?.slice(2)).toEqual([
      "repos/corekraft/kore/commits?sha=main&since=2026-02-09T00:00:00Z&until=2026-02-10T00:00:00Z",
      "2026-02-09T00:00:00Z",
    ]);
  });

  it("ignores a commit whose id is not hex, or that has no time", async () => {
    vi.mocked(pages).mockResolvedValue([
      {
        sha: "XYZ1234",
        commit: { message: 'Revert "x"', committer: { date: T } },
      },
      { sha: "abc1234", commit: { message: 'Revert "x"', committer: {} } },
    ]);
    expect(await ids()).toEqual([]);
  });

  it("returns the message of a commit listing that failed", async () => {
    vi.mocked(pages).mockResolvedValue("gh api commits failed");
    expect(await ids()).toBe("gh api commits failed");
  });
});
