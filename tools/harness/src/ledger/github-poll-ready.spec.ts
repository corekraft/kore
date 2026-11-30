import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRunner } from "./ledger-support.js";
import {
  blockedBy,
  closedBlocker,
  fullPage,
  labelled,
  listAnswer,
  readyIssue,
  readyPages,
  readySearch,
  type ReadyGh,
} from "./github-poll-ready-support.js";
import { asRecord, count, json, list, when, type Raw } from "./github-gh.js";
import { readyEvents } from "./github-poll-ready.js";

// A factory, not an automock: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  asRecord: vi.fn(),
  count: vi.fn(),
  json: vi.fn(),
  list: vi.fn(),
  when: vi.fn(),
}));

const REPO = "corekraft/kore";
const LABEL_AT_7 = labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z");

/** The helpers, stubbed to what they promise: records, present times and whole counts. */
beforeEach(() => {
  vi.mocked(asRecord).mockImplementation((value): Raw =>
    typeof value === "object" && value !== null
      ? Object.fromEntries(Object.entries(value))
      : {},
  );
  vi.mocked(when).mockImplementation((value) =>
    typeof value === "string" ? value : undefined,
  );
  vi.mocked(count).mockImplementation((value) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 1
      ? value
      : undefined,
  );
});

/** One read of the ready issues, over what `gh` answers. */
function setup(gh: ReadyGh) {
  const runner = fakeRunner();
  const refresh = vi.fn(() => Promise.resolve());
  // A test's queued page answers must not reach the next test's read.
  vi.mocked(json).mockReset();
  vi.mocked(json).mockResolvedValue(gh.search ?? readySearch([]));
  vi.mocked(list).mockImplementation(listAnswer(gh));
  // The events of one full lap; the lap's own shape is asserted in github-poll-ready-lap.spec.ts.
  const read = async () => {
    const got = await readyEvents(runner, refresh, REPO);
    return typeof got === "string" ? got : got.events;
  };
  return { runner, refresh, read };
}

/** One issue #7, ready-for-agent and unblocked, with the timeline and blockers given. */
const issue7 = (gh: Omit<ReadyGh, "search">) =>
  setup({ search: readySearch([readyIssue(7)]), ...gh });

/** The listings that were read, by what each read. */
const reads = (what: string) =>
  vi.mocked(list).mock.calls.filter((c) => c[1].endsWith(what));

/** The issue.ready event for #7 under the given readiness and date. */
const ready7 = (tag: number | string, occurredAt: string) => ({
  id: `github:issue.ready:7:${tag}`,
  source: "github",
  kind: "issue.ready",
  occurredAt,
  number: 7,
});

describe("readyEvents: when an issue becomes ready", () => {
  it("emits one issue.ready for a ready-for-agent issue with no open blocker, keyed by the label that made it ready", async () => {
    const { read } = issue7({ timeline: [[LABEL_AT_7]] });
    expect(await read()).toEqual([ready7(11, "2026-01-07T00:00:00Z")]);
  });

  it("emits the same id on every read, so a re-poll can tell it already holds the readiness", async () => {
    const { read } = issue7({ timeline: [[LABEL_AT_7]] });
    expect(await read()).toEqual(await read());
  });

  it("asks GitHub for this repo's open ready-for-agent issues, and the timeline and blockers of each", async () => {
    const { runner, read } = issue7({ timeline: [[LABEL_AT_7]] });
    await read();
    expect(vi.mocked(json).mock.calls[0]?.[2]?.[3]).toContain(
      `repo:${REPO} is:issue is:open label:ready-for-agent`,
    );
    expect(vi.mocked(list).mock.calls.map((c) => [c[0], c[2]])).toEqual([
      [runner, ["api", `repos/${REPO}/issues/7/timeline?per_page=100&page=1`]],
      [
        runner,
        ["api", `repos/${REPO}/issues/7/dependencies/blocked_by?per_page=100`],
      ],
    ]);
  });

  it("refreshes the poll's lock after each gh call", async () => {
    const { refresh, read } = issue7({ timeline: [[LABEL_AT_7]] });
    await read();
    // The search, one timeline page and the blockers.
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("emits nothing for an issue with an open blocker, and reads no timeline for it", async () => {
    const { read } = setup({
      search: readySearch([readyIssue(7, 1)]),
      timeline: [[LABEL_AT_7]],
    });
    expect(await read()).toEqual([]);
    expect(list).not.toHaveBeenCalled();
  });

  it("emits nothing when no open issue carries ready-for-agent", async () => {
    const { read } = setup({});
    expect(await read()).toEqual([]);
    expect(list).not.toHaveBeenCalled();
  });
});

describe("readyEvents: a readiness after a re-block", () => {
  it("gives a readiness that follows a re-block a new id, keyed and dated by the last blocker link", async () => {
    const { read } = issue7({
      timeline: [[LABEL_AT_7, blockedBy(12, "2026-01-09T00:00:00Z")]],
    });
    expect(await read()).toEqual([ready7(12, "2026-01-09T00:00:00Z")]);
  });

  it("keys on the ready-for-agent label, not on a later label", async () => {
    const { read } = issue7({
      timeline: [[LABEL_AT_7, labelled(13, "plan-18", "2026-01-08T00:00:00Z")]],
    });
    expect(await read()).toEqual([ready7(11, "2026-01-07T00:00:00Z")]);
  });

  it("keys an issue with no readiness event on its timeline as created, dated by when it opened", async () => {
    const { read } = issue7({ timeline: [[]] });
    expect(await read()).toEqual([ready7("created", "2026-01-05T00:00:00Z")]);
  });
});

describe("readyEvents: a readiness dated by its blockers", () => {
  it("dates a readiness by a blocker that closed after the label was set, and keeps the label's id", async () => {
    const { read } = issue7({
      timeline: [[blockedBy(12, "2026-01-06T00:00:00Z"), LABEL_AT_7]],
      blockers: [closedBlocker(12, "2026-01-09T00:00:00Z")],
    });
    expect(await read()).toEqual([ready7(11, "2026-01-09T00:00:00Z")]);
  });

  it("dates a readiness by the label when every blocker closed before the label was set", async () => {
    const { read } = issue7({
      timeline: [[blockedBy(12, "2026-01-05T12:00:00Z"), LABEL_AT_7]],
      blockers: [closedBlocker(12, "2026-01-06T00:00:00Z")],
    });
    expect(await read()).toEqual([ready7(11, "2026-01-07T00:00:00Z")]);
  });

  it("dates a readiness by the latest close of several closed blockers", async () => {
    const { read } = issue7({
      timeline: [[LABEL_AT_7]],
      blockers: [
        closedBlocker(12, "2026-01-08T00:00:00Z"),
        closedBlocker(13, "2026-01-09T00:00:00Z"),
      ],
    });
    expect(await read()).toEqual([ready7(11, "2026-01-09T00:00:00Z")]);
  });
});

describe("readyEvents: a timeline it reads in pages", () => {
  it("reads every timeline page, so a readiness on a later page still counts", async () => {
    const { read } = issue7({ timeline: [fullPage(), [LABEL_AT_7]] });
    expect(await read()).toEqual([ready7(11, "2026-01-07T00:00:00Z")]);
    expect(reads("timeline")).toHaveLength(2);
  });

  it("refuses a timeline that runs past the pages it reads, rather than guess its readiness", async () => {
    const { read } = issue7({
      timeline: Array.from({ length: 10 }, () => fullPage()),
    });
    expect(await read()).toBe(
      "gh issue 7 timeline has more than 1000 events, so its readiness may be missing; raise MAX_TIMELINE_PAGES in github-poll-ready.ts.",
    );
    expect(reads("blockers")).toHaveLength(0);
  });

  it("returns the message of a timeline it cannot read", async () => {
    const { read } = issue7({ timeline: "gh issue 7 timeline failed" });
    expect(await read()).toBe("gh issue 7 timeline failed");
  });
});

/** One read over the search pages given, answered in order; every timeline and blocker list is empty. */
function paged(pages: unknown[]) {
  const read = setup({}).read;
  for (const page of pages) {
    vi.mocked(json).mockResolvedValueOnce(page);
  }
  return read;
}

/** The arguments of each search call, in order. */
const searches = () => vi.mocked(json).mock.calls.map((c) => c[2]);

/** Issues #1 to #n, each ready and unblocked. */
const issues = (n: number) =>
  Array.from({ length: n }, (_, i) => readyIssue(i + 1));

describe("readyEvents: a search it reads in pages", () => {
  it("reads every search page, so each of 150 ready issues gets its readiness, the second page asked after the first's cursor", async () => {
    const read = paged(readyPages(issues(150)));
    const got = await read();
    expect(Array.isArray(got) && got.map((e) => e.number)).toEqual(
      issues(150).map((i) => i.number),
    );
    expect(searches()).toHaveLength(2);
    expect(searches()[0]).not.toContain("after=cursor-1");
    expect(searches()[1]).toEqual([
      ...(searches()[0] ?? []),
      "-f",
      "after=cursor-1",
    ]);
  });

  it("makes one search call for 100 ready issues, as a single page did", async () => {
    const read = paged(readyPages(issues(100)));
    const got = await read();
    expect(Array.isArray(got) && got).toHaveLength(100);
    expect(searches()).toHaveLength(1);
    expect(searches()[0]).toHaveLength(4);
  });

  it("refreshes the poll's lock after each search page", async () => {
    const { refresh, read } = setup({});
    vi.mocked(json).mockResolvedValueOnce(
      readySearch([readyIssue(7, 1)], true, "cursor-1"),
    );
    await read();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("refuses a search that runs past the pages it reads, and reads no timeline", async () => {
    const read = paged(
      Array.from({ length: 11 }, (_, i) =>
        readySearch([readyIssue(i + 1)], true, `cursor-${i + 1}`),
      ),
    );
    expect(await read()).toBe(
      "The ready-for-agent search lists a page past 1000 open issues, so some may be missing. GitHub search returns at most 1000 results; split the search in github-poll-ready.ts to read the rest.",
    );
    expect(searches()).toHaveLength(10);
    expect(list).not.toHaveBeenCalled();
  });

  it("refuses a search that reports 1200 open issues when its ten pages hold 1000, naming both numbers, and reads no timeline", async () => {
    const read = paged(readyPages(issues(1000), 100, 1200));
    expect(await read()).toBe(
      "The ready-for-agent search reports 1200 open issues but its pages read 1000, so some may be missing. GitHub search returns at most 1000 results; split the search in github-poll-ready.ts to read the rest.",
    );
    expect(searches()).toHaveLength(10);
    expect(list).not.toHaveBeenCalled();
  });

  it("reads an empty search that reports no issues as ready for nothing, not as a refusal", async () => {
    const { read } = setup({ search: readySearch([], false, null, 0) });
    expect(await read()).toEqual([]);
  });

  it("returns the message of a later search page that failed", async () => {
    const read = paged([
      readySearch([readyIssue(7)], true, "cursor-1"),
      "gh ready-for-agent search failed",
    ]);
    expect(await read()).toBe("gh ready-for-agent search failed");
    expect(list).not.toHaveBeenCalled();
  });
});

describe("readyEvents: a search it cannot read", () => {
  it("returns the message of a search that failed", async () => {
    const { read } = setup({ search: "gh ready-for-agent search failed" });
    expect(await read()).toBe("gh ready-for-agent search failed");
  });

  it("refuses a search that says a later page exists but names no cursor for it", async () => {
    const { read } = setup({ search: readySearch([readyIssue(7)], true) });
    expect(await read()).toMatch(/did not print the issue search/);
    expect(list).not.toHaveBeenCalled();
  });

  it("refuses a search that does not say how many blockers an issue has", async () => {
    const { read } = setup({
      search: readySearch([{ number: 7, createdAt: "2026-01-05T00:00:00Z" }]),
    });
    expect(await read()).toBe(
      "gh ready-for-agent search did not print the issue search the poll reads; the gh version may have changed its output.",
    );
  });

  it("refuses a search with no issue list", async () => {
    const { read } = setup({ search: { data: {} } });
    expect(await read()).toMatch(/did not print the issue search/);
  });

  it("refuses a search that does not say how many open issues it holds, so the poll cannot check it read them all", async () => {
    const { read } = setup({
      search: {
        data: {
          search: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [readyIssue(7)],
          },
        },
      },
    });
    expect(await read()).toMatch(/did not print the issue search/);
    expect(list).not.toHaveBeenCalled();
  });
});

describe("readyEvents: a blocker list it cannot read", () => {
  it("returns the message of a blocker list it cannot read, rather than date the readiness without it", async () => {
    const { read } = issue7({
      timeline: [[LABEL_AT_7]],
      blockers: "gh issue 7 blockers did not print JSON",
    });
    expect(await read()).toBe("gh issue 7 blockers did not print JSON");
  });

  it("refuses a blocker list that fills a page, since a later blocker may hold the latest close", async () => {
    const { read } = issue7({
      timeline: [[LABEL_AT_7]],
      blockers: Array.from({ length: 100 }, (_, i) =>
        closedBlocker(100 + i, "2026-01-06T00:00:00Z"),
      ),
    });
    expect(await read()).toBe(
      "gh issue 7 blockers has 100 or more entries, so the latest close may be missing; raise BLOCKERS_PAGE in github-poll-ready.ts.",
    );
  });
});
