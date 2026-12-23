import { describe, expect, it } from "vitest";
import {
  ISSUE_LABELS,
  MERGED_PULLS,
  OPEN_PULLS,
  issuesReply,
  pullNode,
  searchReply,
  sourceWith,
} from "./mandate-github-support.js";
import { githubMandateSourceOf } from "./mandate-github.js";
import type { Fetch } from "./ingest.js";
import { mandatesOf } from "./mandates.js";

const SECOND_OPEN_PAGE = '"after":"open-page-2"';
const OBSERVED_AT = "2026-12-23T00:00:00Z";

function open(count: number, ref: number, createdAt: string) {
  return Array.from({ length: count }, () =>
    pullNode(`Refs #${ref}`, { createdAt }),
  );
}

const ROW_READS = {
  "/labels/": { status: 200 },
  "/commits/": { status: 200, body: { sha: "a".repeat(40) } },
  issueCount: {
    status: 200,
    body: { data: { closed: { issueCount: 0 }, total: { issueCount: 0 } } },
  },
};

const LABELS = issuesReply({
  7165: ["tier:now-1"],
  7170: ["product-app-flags"],
});

describe("more than 100 open pull requests", () => {
  it("shows the true count and the oldest age of each product row", async () => {
    const { source, requested, warnings } = sourceWith({
      ...ROW_READS,
      [SECOND_OPEN_PAGE]: searchReply([
        ...open(35, 7170, "2026-12-19T00:00:00Z"),
        ...open(1, 7165, "2026-12-10T00:00:00Z"),
      ]),
      [OPEN_PULLS]: searchReply(
        [
          ...open(99, 7165, "2026-12-20T00:00:00Z"),
          ...open(1, 7170, "2026-12-21T00:00:00Z"),
        ],
        true,
        "open-page-2",
      ),
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: LABELS,
    });

    const rows = await mandatesOf({
      source,
      observedAt: OBSERVED_AT,
      releaseCommit: null,
    });

    expect(rows.slice(0, 3)).toMatchObject([
      { name: "Undercurrent", openPulls: 100, oldestOpenPullHours: 312 },
      { name: "feature flags", openPulls: 36, oldestOpenPullHours: 96 },
      { name: "attachments", openPulls: 0, oldestOpenPullHours: "none" },
    ]);
    expect(
      requested.filter((call) => call.body.includes(OPEN_PULLS)),
    ).toHaveLength(2);
    expect(
      requested.filter((call) => call.body.includes(ISSUE_LABELS)),
    ).toHaveLength(1);
    expect(warnings).toEqual([]);
  });
});

function openingBetweenPages(pulls: ReturnType<typeof open>): Fetch {
  const list = [...pulls];
  return async (_url, init) => {
    const body = String(init?.body);
    let reply = searchReply([]);
    if (body.includes(ISSUE_LABELS)) {
      reply = LABELS;
    } else if (body.includes("is:open")) {
      const second = body.includes(SECOND_OPEN_PAGE);
      const oldestFirst = body.includes("sort:created-asc");
      const sorted = list.toSorted(
        (a, b) =>
          (oldestFirst ? 1 : -1) * a.createdAt.localeCompare(b.createdAt),
      );
      reply = searchReply(
        sorted.slice(second ? 100 : 0, second ? 200 : 100),
        !second,
        "open-page-2",
      );
      if (!second) {
        list.push(...open(1, 7170, "2026-12-22T00:00:00Z"));
      }
    }
    return new Response(JSON.stringify(reply.body));
  };
}

describe("a pull request that opens between two page reads", () => {
  it("counts each open pull request once", async () => {
    const source = githubMandateSourceOf({
      token: undefined,
      fetch: openingBetweenPages([
        ...open(50, 7000, "2026-12-21T00:00:00Z"),
        ...open(1, 7165, "2026-12-20T00:00:00Z"),
        ...open(99, 7000, "2026-12-19T00:00:00Z"),
      ]),
    });

    expect(await source.openPulls("tier:now-1")).toMatchObject({ count: 1 });
    expect(await source.openPulls("product-app-flags")).toMatchObject({
      count: 1,
    });
  });
});

describe("the page limit of the open pull requests", () => {
  it("answers unknown past five pages, and says that the limit is five pages", async () => {
    const { source, requested, warnings } = sourceWith({
      [OPEN_PULLS]: searchReply(open(1, 7165, "2026-12-20T00:00:00Z"), true),
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: LABELS,
    });

    expect(await source.openPulls("tier:now-1")).toBeNull();
    expect(
      requested.filter((call) => call.body.includes(OPEN_PULLS)),
    ).toHaveLength(5);
    expect(warnings).toEqual([
      expect.stringMatching(/open pull requests .* five pages of 100/u),
    ]);
  });

  it("answers unknown when a page has a next page but no end cursor", async () => {
    const { source, requested, warnings } = sourceWith({
      [OPEN_PULLS]: searchReply(
        open(1, 7165, "2026-12-20T00:00:00Z"),
        true,
        null,
      ),
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: LABELS,
    });

    expect(await source.openPulls("tier:now-1")).toBeNull();
    expect(
      requested.filter((call) => call.body.includes(OPEN_PULLS)),
    ).toHaveLength(1);
    expect(warnings).toEqual([expect.stringContaining("end cursor")]);
  });

  it("answers unknown, and not a part count, when a later page cannot be read", async () => {
    const { source, warnings } = sourceWith({
      [SECOND_OPEN_PAGE]: { status: 502, body: {} },
      [OPEN_PULLS]: searchReply(
        open(100, 7165, "2026-12-20T00:00:00Z"),
        true,
        "open-page-2",
      ),
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: LABELS,
    });

    expect(await source.openPulls("tier:now-1")).toBeNull();
    expect(warnings).toEqual([expect.stringContaining("502")]);
  });
});
