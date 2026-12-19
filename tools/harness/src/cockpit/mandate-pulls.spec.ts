import { describe, expect, it } from "vitest";
import {
  issuesNamedBy,
  labelsByIssueOf,
  labelsQueryBody,
  pageOf,
  pullSearchBody,
  pullsNaming,
  reachesBack,
  earliestOf,
  latestOf,
  type PullNode,
} from "./mandate-pulls.js";

const KORE = "corekraft/kore";

function pull(issues: number[], dates: Partial<PullNode> = {}): PullNode {
  return {
    createdAt: "2026-12-17T10:00:00Z",
    mergedAt: null,
    updatedAt: "2026-12-17T10:00:00Z",
    issues,
    ...dates,
  };
}

function searchBody(nodes: unknown[], hasNextPage = false): unknown {
  return {
    data: {
      search: {
        pageInfo: {
          hasNextPage,
          endCursor: hasNextPage ? "cursor-next" : null,
        },
        nodes,
      },
    },
  };
}

describe("the pull request search", () => {
  it("asks for the body and the dates of each pull request that matches the qualifiers", () => {
    const body: { query: string; variables: { q: string } } = JSON.parse(
      pullSearchBody(KORE, "is:open"),
    );

    expect(body.variables.q).toBe("repo:corekraft/kore is:pr is:open");
    expect(body.query).toContain("body");
    expect(body.query).toContain("mergedAt");
  });

  it("asks for the page that follows a cursor, and for the first page with none", () => {
    const next = JSON.parse(pullSearchBody(KORE, "is:open", "cursor-next"));

    expect(
      JSON.parse(pullSearchBody(KORE, "is:open")).variables.after,
    ).toBeNull();
    expect(next.variables.after).toBe("cursor-next");
  });
});

describe("the issues that a pull request body names", () => {
  it("names each issue that the body refers to with Refs", () => {
    expect(issuesNamedBy("Fixes the rows.\n\nRefs #7165", KORE)).toEqual([
      7165,
    ]);
  });

  it("names the issue of a link to an issue of the same repository", () => {
    expect(
      issuesNamedBy(
        "Ticket: https://github.com/corekraft/kore/issues/7166 for the tier.",
        KORE,
      ),
    ).toEqual([7166]);
  });

  it("ignores a link to an issue of another repository", () => {
    expect(
      issuesNamedBy(
        "See https://github.com/corekraft/undercurrent/issues/7167",
        KORE,
      ),
    ).toEqual([]);
  });

  it("names no issue for a body with no reference", () => {
    expect(issuesNamedBy("Fixes nothing that has a ticket.", KORE)).toEqual([]);
  });
});

describe("the pull requests of a page", () => {
  it("reads each pull request with the issues its body names, once each", () => {
    const page = pageOf(
      searchBody([
        {
          body: "Refs #7165\nRefs #7165",
          createdAt: "2026-12-17T10:00:00Z",
          mergedAt: null,
          updatedAt: "2026-12-17T11:00:00Z",
        },
      ]),
      KORE,
    );

    expect(page).toEqual({
      hasNextPage: false,
      endCursor: null,
      pulls: [
        {
          createdAt: "2026-12-17T10:00:00Z",
          mergedAt: null,
          updatedAt: "2026-12-17T11:00:00Z",
          issues: [7165],
        },
      ],
    });
  });

  it("reports whether GitHub holds a further page, and the cursor that reads it", () => {
    expect(pageOf(searchBody([], true), KORE)).toEqual({
      hasNextPage: true,
      endCursor: "cursor-next",
      pulls: [],
    });
  });

  it("refuses a page that GitHub answered with errors", () => {
    expect(
      pageOf({ errors: [{ message: "Something went wrong" }] }, KORE),
    ).toBeNull();
  });

  it("refuses a page with a pull request that has no creation date", () => {
    expect(
      pageOf(
        searchBody([{ body: "", mergedAt: null, updatedAt: "2026-12-17" }]),
        KORE,
      ),
    ).toBeNull();
  });
});

describe("the labels of the issues that pull requests name", () => {
  it("asks for the labels of each issue in one query", () => {
    const body: { query: string; variables: { owner: string; name: string } } =
      JSON.parse(labelsQueryBody(KORE, [7165, 7170]));

    expect(body.query).toContain("i7165: issue(number: 7165)");
    expect(body.query).toContain("i7170: issue(number: 7170)");
    expect(body.variables).toEqual({ owner: "corekraft", name: "kore" });
  });

  it("maps each issue number to the names of its labels", () => {
    const labels = labelsByIssueOf(
      {
        data: {
          repository: {
            i7165: { labels: { nodes: [{ name: "tier:now-3" }] } },
            i7170: { labels: { nodes: [] } },
          },
        },
      },
      [7165, 7170],
    );

    expect(labels).toEqual(
      new Map([
        [7165, ["tier:now-3"]],
        [7170, []],
      ]),
    );
  });

  it("refuses an answer with no repository", () => {
    expect(
      labelsByIssueOf(
        { errors: [{ message: "Something went wrong" }] },
        [7165],
      ),
    ).toBeNull();
  });
});

describe("the pull requests that name a label", () => {
  it("keeps the pull requests whose named issue carries the label", () => {
    const labels = new Map([
      [7165, ["tier:now-3"]],
      [7170, ["tier:now-1"]],
    ]);
    const named = pullsNaming(
      [pull([7165]), pull([7170]), pull([])],
      "tier:now-3",
      labels,
    );

    expect(named).toEqual([pull([7165])]);
  });

  it("keeps no pull request when no named issue carries the label", () => {
    expect(
      pullsNaming([pull([7165])], "product-app-flags", new Map([[7165, []]])),
    ).toEqual([]);
  });
});

describe("the dates of pull requests", () => {
  it("finds the earliest and the latest of a list of dates", () => {
    const dates = ["2026-12-18T10:00:00Z", "2026-12-16T10:00:00Z"];

    expect(earliestOf(dates)).toBe("2026-12-16T10:00:00Z");
    expect(latestOf(dates)).toBe("2026-12-18T10:00:00Z");
  });

  it("finds no date in an empty list", () => {
    expect(earliestOf([])).toBeNull();
    expect(latestOf([])).toBeNull();
  });

  it("reaches back when the latest merge is not older than the oldest update of the page", () => {
    const pulls = [
      pull([7165], { updatedAt: "2026-12-11T00:00:00Z" }),
      pull([7170], { updatedAt: "2026-12-18T00:00:00Z" }),
    ];

    expect(reachesBack("2026-12-12T00:00:00Z", pulls)).toBe(true);
    expect(reachesBack("2026-12-10T12:00:00Z", pulls)).toBe(false);
    expect(reachesBack(null, pulls)).toBe(false);
  });
});
