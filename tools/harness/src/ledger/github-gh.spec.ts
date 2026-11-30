import { beforeEach, describe, expect, it, vi } from "vitest";
import { failed, fakeRunner, ok } from "./ledger-support.js";
import { rateLimited } from "./github-rate.js";
import { isTimestamp } from "./schema.js";
import {
  asRecord,
  count,
  json,
  list,
  pages,
  pagesUpTo,
  when,
} from "./github-gh.js";

vi.mock("./schema.js", () => ({ isTimestamp: vi.fn() }));
// The constants and the BudgetSpent error class stay real; only rateLimited has behaviour.
vi.mock("./github-rate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./github-rate.js")>()),
  rateLimited: vi.fn(),
}));

beforeEach(() => {
  // Every listed date is a timestamp here, so paging reads the dates it is given.
  vi.mocked(isTimestamp).mockReturnValue(true);
});

describe("asRecord, when and count", () => {
  it("returns an object as it is, and any other value as an empty record", () => {
    const raw = { a: 1 };
    expect(asRecord(raw)).toBe(raw);
    expect(asRecord(null)).toEqual({});
    expect(asRecord("text")).toEqual({});
  });

  it("keeps a string only when the schema accepts it as a timestamp", () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    expect(when("2026-01-02T03:04:05Z")).toBe("2026-01-02T03:04:05Z");
    expect(vi.mocked(isTimestamp).mock.calls).toEqual([
      ["2026-01-02T03:04:05Z"],
    ]);
    vi.mocked(isTimestamp).mockReturnValue(false);
    expect(when("soon")).toBeUndefined();
    expect(when(5)).toBeUndefined();
  });

  it.each<[unknown, number | undefined]>([
    [3, 3],
    [1, 1],
    [0, undefined],
    [-1, undefined],
    [1.5, undefined],
    ["7", undefined],
  ])(
    "keeps a count only when it is a whole number of one or more: %j",
    (value, expected) => {
      expect(count(value)).toBe(expected);
    },
  );
});

describe("json", () => {
  it("returns the parsed output of a successful call", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(ok('{"a":1}'));
    expect(await json(runner, "api x", ["api", "x"])).toEqual({ a: 1 });
    expect(runner.run.mock.calls).toEqual([["gh", ["api", "x"]]]);
  });

  it("names the failed call and its stderr, and says how to check gh", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(failed(1, "boom"));
    expect(await json(runner, "api x", ["api", "x"])).toBe(
      "gh api x failed: boom. Is gh installed and logged in (gh auth status)?",
    );
    expect(rateLimited).not.toHaveBeenCalled();
  });

  it("falls back to the exit code when the call printed no text", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(failed(2, ""));
    expect(await json(runner, "pr list", ["pr"])).toBe(
      "gh pr list failed: exit code 2. Is gh installed and logged in (gh auth status)?",
    );
  });

  it("answers a rate limit with the rate limit message, not the cause", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(failed(1, "API rate limit exceeded"));
    vi.mocked(rateLimited).mockResolvedValue("rate limited");
    expect(await json(runner, "api x", ["api", "x"])).toBe("rate limited");
    expect(vi.mocked(rateLimited).mock.calls).toEqual([
      [{ runner, refresh: expect.any(Function) }, "api x"],
    ]);
  });

  it("says the gh version may have changed when the output is not JSON", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(ok("not json"));
    expect(await json(runner, "api x", ["api", "x"])).toBe(
      "gh api x did not print JSON; the gh version may have changed its output.",
    );
  });
});

describe("list", () => {
  it("returns each element as a record, so a non-object becomes an empty one", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(ok('[{"number":1},2,null]'));
    expect(await list(runner, "pr list", ["pr", "list"])).toEqual([
      { number: 1 },
      {},
      {},
    ]);
  });

  it("refuses output that is not a JSON array", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(ok('{"number":1}'));
    expect(await list(runner, "pr list", ["pr", "list"])).toBe(
      "gh pr list did not print a JSON list; the gh version may have changed its output.",
    );
  });

  it("passes a failed call's message through unchanged", async () => {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(failed(1, "nope"));
    expect(await list(runner, "pr list", ["pr", "list"])).toBe(
      "gh pr list failed: nope. Is gh installed and logged in (gh auth status)?",
    );
  });
});

/** Answers each page request with the next array of `pages`, by the page number in the path. */
function answerPages(
  runner: ReturnType<typeof fakeRunner>,
  ...listings: unknown[][]
) {
  runner.run.mockImplementation((_command, args) => {
    const page = Number(/&page=(\d+)/.exec(args.join(" "))?.[1]);
    return Promise.resolve(ok(JSON.stringify(listings[page - 1] ?? [])));
  });
}

const full = (createdAt: string) =>
  Array.from({ length: 100 }, () => ({ created_at: createdAt }));

describe("pages", () => {
  it("reads pages until one is short, and returns them all in order", async () => {
    const runner = fakeRunner();
    answerPages(runner, full("2026-01-05T00:00:00Z"), [{ id: 3 }]);
    const got = await pages(runner, "api x", "repos/a/b");
    expect(Array.isArray(got) && got.length).toBe(101);
    expect(runner.run.mock.calls.map((c) => c[1])).toEqual([
      ["api", "repos/a/b?per_page=100&page=1"],
      ["api", "repos/a/b?per_page=100&page=2"],
    ]);
  });

  it("uses & to join the paging query onto a path that already has one", async () => {
    const runner = fakeRunner();
    answerPages(runner, [{ id: 1 }]);
    await pages(runner, "api x", "repos/a/b?sort=created");
    expect(runner.run.mock.calls[0]?.[1]).toEqual([
      "api",
      "repos/a/b?sort=created&per_page=100&page=1",
    ]);
  });

  it("stops at a page whose oldest entry is at or before since", async () => {
    const runner = fakeRunner();
    answerPages(
      runner,
      full("2026-01-05T00:00:00Z"),
      full("2026-01-01T00:00:00Z"),
    );
    const got = await pages(
      runner,
      "api x",
      "repos/a/b",
      "2026-01-03T00:00:00Z",
    );
    expect(Array.isArray(got) && got.length).toBe(200);
    expect(runner.run).toHaveBeenCalledTimes(2);
  });

  it("reads the committer date of a commit when there is no created_at", async () => {
    const runner = fakeRunner();
    const commits = Array.from({ length: 100 }, () => ({
      commit: { committer: { date: "2025-12-01T00:00:00Z" } },
    }));
    answerPages(runner, commits, [{ id: 9 }]);
    await pages(
      runner,
      "api commits",
      "repos/a/b/commits",
      "2026-01-01T00:00:00Z",
    );
    expect(runner.run).toHaveBeenCalledTimes(1);
  });

  it("returns the message of the page that failed, and discards the earlier pages", async () => {
    const runner = fakeRunner();
    runner.run
      .mockResolvedValueOnce(ok(JSON.stringify(full("2026-01-05T00:00:00Z"))))
      .mockResolvedValueOnce(failed(1, "gone"));
    expect(await pages(runner, "api x", "repos/a/b")).toBe(
      "gh api x failed: gone. Is gh installed and logged in (gh auth status)?",
    );
  });
});

/** `length` commits as the commits API lists them, each committed at `date`. */
const commits = (length: number, date: string) =>
  Array.from({ length }, () => ({ commit: { committer: { date } } }));

const WINDOW = "2026-11-21T07:40:08Z";
const COMMITS = `repos/a/b/commits?sha=main&since=${WINDOW}`;

describe("pages: a stale window caught up through since=", () => {
  it("reads an 8-day window of 450 commits in five calls, each carrying since=, and returns all 450", async () => {
    const runner = fakeRunner();
    answerPages(
      runner,
      commits(100, "2026-11-29T00:00:00Z"),
      commits(100, "2026-11-27T00:00:00Z"),
      commits(100, "2026-11-25T00:00:00Z"),
      commits(100, "2026-11-23T00:00:00Z"),
      commits(50, "2026-11-21T09:00:00Z"),
    );
    const got = await pages(runner, "api commits", COMMITS, WINDOW);
    expect(Array.isArray(got) && got.length).toBe(450);
    expect(runner.run.mock.calls.map((c) => c[1])).toEqual(
      [1, 2, 3, 4, 5].map((page) => [
        "api",
        `${COMMITS}&per_page=100&page=${page}`,
      ]),
    );
  });

  it("makes one call, as before, for a window that fits in one page", async () => {
    const runner = fakeRunner();
    answerPages(runner, commits(40, "2026-11-29T00:00:00Z"));
    const got = await pages(runner, "api commits", COMMITS, WINDOW);
    expect(Array.isArray(got) && got.length).toBe(40);
    expect(runner.run.mock.calls).toEqual([
      ["gh", ["api", `${COMMITS}&per_page=100&page=1`]],
    ]);
  });
});

/** Ten full pages, 16 hours apart from 2026-11-28 back to 2026-11-22, none of which reaches the window start. */
const tenFullPages = () =>
  Array.from({ length: 10 }, (_, i) =>
    full(
      new Date(Date.parse("2026-11-28T00:00:00Z") - i * 16 * 3_600_000)
        .toISOString()
        .replace(".000Z", "Z"),
    ),
  );

describe("pages: past the page bound it fails closed", () => {
  it.each<[string | undefined, string]>([
    [
      undefined,
      "gh api x had more than 1000 entries, the most one poll reads (MAX_PAGES in github-gh.ts), so some would be missing. Pass --since with a later time.",
    ],
    [
      "2026-11-01T00:00:00Z",
      "gh api x had more than 1000 entries since 2026-11-01T00:00:00Z, the most one poll reads (MAX_PAGES in github-gh.ts), so some would be missing. The window starts a day before the latest recorded signal, and nothing is recorded until a poll succeeds, so every later poll starts there too; --since only moves the start earlier. Raise MAX_PAGES to read the whole window.",
    ],
  ])(
    "refuses a listing of more than ten full pages, naming the bound and the window start %s, and stops asking",
    async (since, message) => {
      const runner = fakeRunner();
      answerPages(runner, ...tenFullPages(), full("2026-11-19T00:00:00Z"));
      const got = await pages(runner, "api x", "repos/a/b", since);
      expect(got).toBe(message);
      expect(got).not.toContain("Poll more often");
      expect(runner.run).toHaveBeenCalledTimes(10);
    },
  );
});

describe("pagesUpTo: a listing read up to the page bound, then warned about", () => {
  it("returns every entry and no warning when the listing reaches the window start", async () => {
    const runner = fakeRunner();
    answerPages(
      runner,
      full("2026-11-29T00:00:00Z"),
      full("2026-11-20T00:00:00Z"),
    );
    expect(await pagesUpTo(runner, "api x", "repos/a/b", WINDOW)).toEqual({
      entries: [
        ...full("2026-11-29T00:00:00Z"),
        ...full("2026-11-20T00:00:00Z"),
      ],
    });
    expect(runner.run).toHaveBeenCalledTimes(2);
  });

  it("past the bound, keeps the 1000 entries it read and warns, naming the bound, the stretch it did not reach and how to record it", async () => {
    const runner = fakeRunner();
    answerPages(runner, ...tenFullPages(), full("2026-11-19T00:00:00Z"));
    expect(
      await pagesUpTo(runner, "api issues/events", "repos/a/b", WINDOW),
    ).toEqual({
      entries: tenFullPages().flat(),
      warning:
        "gh api issues/events reached back only to 2026-11-22T00:00:00Z after 1000 entries, the most one poll reads (MAX_PAGES in github-gh.ts). What it read is recorded. Its entries from 2026-11-21T07:40:08Z to 2026-11-22T00:00:00Z stay unrecorded under this bound, by design. To record them, raise MAX_PAGES in github-gh.ts and poll once more with --since 2026-11-21T07:40:08Z.",
    });
    expect(runner.run).toHaveBeenCalledTimes(10);
  });

  it("past the bound with no window start, warns that the entries before the oldest it read stay unrecorded, and says how to reach back past them", async () => {
    const runner = fakeRunner();
    answerPages(runner, ...tenFullPages());
    const got = await pagesUpTo(runner, "api x", "repos/a/b");
    expect(typeof got !== "string" && got.warning).toBe(
      "gh api x reached back only to 2026-11-22T00:00:00Z after 1000 entries, the most one poll reads (MAX_PAGES in github-gh.ts). What it read is recorded. Its entries before 2026-11-22T00:00:00Z stay unrecorded under this bound, by design. To record them, raise MAX_PAGES in github-gh.ts and poll once more with a --since that reaches back past them.",
    );
  });

  it("returns the message of a page that failed, and keeps nothing", async () => {
    const runner = fakeRunner();
    runner.run
      .mockResolvedValueOnce(ok(JSON.stringify(full("2026-11-29T00:00:00Z"))))
      .mockResolvedValueOnce(failed(1, "gone"));
    expect(await pagesUpTo(runner, "api x", "repos/a/b", WINDOW)).toBe(
      "gh api x failed: gone. Is gh installed and logged in (gh auth status)?",
    );
  });
});
