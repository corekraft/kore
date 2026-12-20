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

const SECOND_PAGE = '"after":"cursor-next"';

function merged(ref: number, at: string) {
  return pullNode(`Refs #${ref}`, { mergedAt: at, updatedAt: at });
}

describe("two reads of the merged pages at the same time", () => {
  it("reads the next page once when two labels need it at the same time", async () => {
    const { source, requested } = sourceWith({
      [SECOND_PAGE]: searchReply([
        merged(7165, "2026-12-16T09:00:00Z"),
        merged(7170, "2026-12-15T09:00:00Z"),
      ]),
      [MERGED_PULLS]: searchReply([merged(7171, "2026-12-18T11:00:00Z")], true),
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({
        7165: ["tier:now-1"],
        7170: ["tier:now-2"],
        7171: ["tier:now-3"],
      }),
    });

    const answers = await Promise.all([
      source.lastMergedAt("tier:now-1"),
      source.lastMergedAt("tier:now-2"),
    ]);

    expect(answers).toEqual(["2026-12-16T09:00:00Z", "2026-12-15T09:00:00Z"]);
    expect(
      requested.filter((call) => call.body.includes(SECOND_PAGE)),
    ).toHaveLength(1);
  });
});

describe("the second page of merged pull requests", () => {
  it("reads the second page to find the last merge of a label that the first page does not hold", async () => {
    const { source, warnings } = sourceWith({
      [SECOND_PAGE]: searchReply([merged(7165, "2026-12-16T09:00:00Z")]),
      [MERGED_PULLS]: searchReply(
        [
          merged(7170, "2026-12-18T11:00:00Z"),
          merged(7170, "2026-12-17T10:00:00Z"),
        ],
        true,
      ),
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({
        7165: ["tier:now-1"],
        7170: ["tier:now-2"],
      }),
    });

    expect(await source.lastMergedAt("tier:now-1")).toBe(
      "2026-12-16T09:00:00Z",
    );
    expect(warnings).toEqual([]);
  });
});

describe("the page cap and the failures of a later page", () => {
  it("says why the last merge is unknown when a page has a next page but no end cursor", async () => {
    const { source, requested, warnings } = sourceWith({
      [MERGED_PULLS]: {
        status: 200,
        body: {
          data: {
            search: {
              pageInfo: { hasNextPage: true, endCursor: null },
              nodes: [merged(7170, "2026-12-18T11:00:00Z")],
            },
          },
        },
      },
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7170: ["tier:now-2"] }),
    });

    expect(await source.lastMergedAt("tier:now-1")).toBeNull();
    expect(
      requested.filter((call) => call.body.includes(MERGED_PULLS)),
    ).toHaveLength(1);
    expect(
      warnings.some(
        (line) => line.includes("tier:now-1") && line.includes("end cursor"),
      ),
    ).toBe(true);
  });

  it("stops at five pages and says why the last merge is unknown", async () => {
    const { source, requested, warnings } = sourceWith({
      [MERGED_PULLS]: searchReply([merged(7170, "2026-12-18T11:00:00Z")], true),
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7170: ["tier:now-2"] }),
    });

    expect(await source.lastMergedAt("tier:now-1")).toBeNull();
    expect(
      requested.filter((call) => call.body.includes(MERGED_PULLS)),
    ).toHaveLength(5);
    expect(
      warnings.some(
        (line) =>
          line.includes("tier:now-1") &&
          line.includes("five pages") &&
          line.includes("30 days"),
      ),
    ).toBe(true);
  });

  it("says why the last merge is unknown when the second page cannot be read", async () => {
    const { source, warnings } = sourceWith({
      [SECOND_PAGE]: { status: 502, body: {} },
      [MERGED_PULLS]: searchReply([merged(7170, "2026-12-18T11:00:00Z")], true),
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7170: ["tier:now-2"] }),
    });

    expect(await source.lastMergedAt("tier:now-1")).toBeNull();
    expect(
      warnings.some(
        (line) => line.includes("merged pull requests") && line.includes("502"),
      ),
    ).toBe(true);
  });
});
