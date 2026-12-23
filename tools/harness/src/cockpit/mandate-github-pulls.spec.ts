import { describe, expect, it } from "vitest";
import { githubMandateSourceOf } from "./mandate-github.js";
import {
  ISSUE_LABELS,
  MERGED_PULLS,
  OPEN_PULLS,
  TOKEN,
  issuesReply,
  pullNode,
  searchReply,
  sourceWith,
} from "./mandate-github-support.js";

describe("the open pull requests of a label", () => {
  it("counts an open pull request under the label of the issue its body names with Refs", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: {
        ...searchReply([
          pullNode("Refs #7165", { createdAt: "2026-12-18T10:00:00Z" }),
          pullNode("Refs #7170", { createdAt: "2026-12-17T10:00:00Z" }),
          pullNode("Refs #7165", { createdAt: "2026-12-16T10:00:00Z" }),
        ]),
      },
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({
        7165: ["tier:now-3"],
        7170: ["tier:now-1"],
      }),
    });

    expect(await source.openPulls("tier:now-3")).toEqual({
      count: 2,
      oldestCreatedAt: "2026-12-16T10:00:00Z",
    });
  });

  it("counts an open pull request under the label of the issue its body links to", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: {
        ...searchReply([
          pullNode(
            "Ticket: https://github.com/corekraft/kore/issues/7166 for the tier.",
            { createdAt: "2026-12-16T10:00:00Z" },
          ),
        ]),
      },
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7166: ["tier:now-4"] }),
    });

    expect(await source.openPulls("tier:now-4")).toEqual({
      count: 1,
      oldestCreatedAt: "2026-12-16T10:00:00Z",
    });
  });

  it("counts no pull request whose body names no issue", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: {
        ...searchReply([pullNode("Fixes nothing that has a ticket.")]),
      },
      [MERGED_PULLS]: searchReply([]),
    });

    expect(await source.openPulls("tier:now-1")).toEqual({
      count: 0,
      oldestCreatedAt: null,
    });
  });
});

describe("the reads that serve the pull request counts", () => {
  it("reads the pull requests and the labels of the issues they name in one query each", async () => {
    const { source, requested } = sourceWith({
      [OPEN_PULLS]: { ...searchReply([pullNode("Refs #7165")]) },
      [MERGED_PULLS]: {
        ...searchReply([
          pullNode("Refs #7170", {
            mergedAt: "2026-12-18T09:30:00Z",
            updatedAt: "2026-12-18T09:30:00Z",
          }),
        ]),
      },
      [ISSUE_LABELS]: issuesReply({
        7165: ["tier:now-3"],
        7170: ["tier:now-1"],
      }),
    });

    await source.openPulls("tier:now-3");
    await source.openPulls("tier:now-1");
    await source.lastMergedAt("tier:now-1");

    expect(
      requested.filter((call) => call.url.endsWith("/graphql")),
    ).toHaveLength(3);
    expect(
      requested.filter((call) => call.body.includes(ISSUE_LABELS)),
    ).toHaveLength(1);
  });

  it("answers unknown past five pages of open pull requests, and says that the limit is five pages", async () => {
    const { source, requested, warnings } = sourceWith({
      [OPEN_PULLS]: { ...searchReply([pullNode("Refs #7165")], true) },
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7165: ["tier:now-3"] }),
    });

    expect(await source.openPulls("tier:now-3")).toBeNull();
    expect(
      requested.filter((call) => call.body.includes(OPEN_PULLS)),
    ).toHaveLength(5);
    expect(warnings).toEqual([
      expect.stringMatching(/open pull requests .* five pages of 100/u),
    ]);
  });

  it("answers no oldest pull request when no pull request names an issue of that label", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: { ...searchReply([pullNode("Refs #7165")]) },
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7165: ["tier:now-1"] }),
    });

    expect(await source.openPulls("product-app-flags")).toEqual({
      count: 0,
      oldestCreatedAt: null,
    });
  });

  it("answers unknown when GitHub returns errors for the search", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: {
        status: 200,
        body: { errors: [{ message: "Something went wrong" }] },
      },
      [MERGED_PULLS]: searchReply([]),
    });

    expect(await source.openPulls("tier:now-3")).toBeNull();
  });
});

describe("the reasons that a pull request read is unknown", () => {
  it("says why the open pull requests are unknown when GitHub refuses the search", async () => {
    const { source, warnings } = sourceWith({
      [OPEN_PULLS]: { status: 403, body: { message: "Forbidden" } },
      [MERGED_PULLS]: searchReply([]),
    });

    expect(await source.openPulls("tier:now-3")).toBeNull();
    expect(
      warnings.some(
        (line) => line.includes("403") && line.includes("GITHUB_TOKEN"),
      ),
    ).toBe(true);
    expect(warnings.every((line) => !line.includes("\n"))).toBe(true);
  });

  it("says why the open pull requests are unknown when the labels of their issues cannot be read", async () => {
    const { source, warnings } = sourceWith({
      [OPEN_PULLS]: { ...searchReply([pullNode("Refs #7165")]) },
      [MERGED_PULLS]: searchReply([]),
      [ISSUE_LABELS]: { status: 502, body: {} },
    });

    expect(await source.openPulls("tier:now-3")).toBeNull();
    expect(
      warnings.some(
        (line) => line.includes("labels of the issues") && line.includes("502"),
      ),
    ).toBe(true);
  });

  it("never logs the token, even when GitHub answers with an error", async () => {
    const { source, warnings } = sourceWith({
      [OPEN_PULLS]: {
        status: 200,
        body: { errors: [{ message: `bad credentials for ${TOKEN}` }] },
      },
      [MERGED_PULLS]: searchReply([]),
    });

    await source.openPulls("tier:now-3");

    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.some((line) => line.includes(TOKEN))).toBe(false);
  });
});

describe("the reasons that a merge read is unknown", () => {
  it("says why the last merge is unknown when the network fails", async () => {
    const warnings: string[] = [];
    const source = githubMandateSourceOf({
      token: TOKEN,
      fetch: async () => {
        throw new Error("connection reset");
      },
      warn: (line) => warnings.push(line),
    });

    expect(await source.lastMergedAt("tier:now-1")).toBeNull();
    expect(
      warnings.some((line) => line.includes("the request to GitHub failed")),
    ).toBe(true);
  });

  it("says why the last merge is unknown when the newest merges do not reach back to the label", async () => {
    const { source, warnings } = sourceWith({
      [MERGED_PULLS]: {
        ...searchReply(
          [
            pullNode("Refs #7165", {
              mergedAt: "2026-12-10T12:00:00Z",
              updatedAt: "2026-12-11T00:00:00Z",
            }),
          ],
          true,
        ),
      },
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7165: ["tier:now-1"] }),
    });

    await source.lastMergedAt("tier:now-1");

    expect(
      warnings.some(
        (line) => line.includes("tier:now-1") && line.includes("30 days"),
      ),
    ).toBe(true);
  });
});

describe("the last merge of a label", () => {
  it("reads the last merge of a label through the issue that the pull request names", async () => {
    const { source, requested } = sourceWith({
      [MERGED_PULLS]: {
        ...searchReply([
          pullNode("Refs #7170", {
            mergedAt: "2026-12-18T11:00:00Z",
            updatedAt: "2026-12-18T11:00:00Z",
          }),
          pullNode("Refs #7165", {
            mergedAt: "2026-12-18T09:30:00Z",
            updatedAt: "2026-12-18T09:30:00Z",
          }),
        ]),
      },
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({
        7165: ["tier:now-1"],
        7170: ["tier:now-2"],
      }),
    });

    expect(await source.lastMergedAt("tier:now-1")).toBe(
      "2026-12-18T09:30:00Z",
    );
    const merged = requested.find((call) => call.body.includes(MERGED_PULLS));
    expect(merged?.body).toContain("merged:>=");
  });

  it("answers none for the last merge when no pull request in the last 30 days names an issue of that label", async () => {
    const { source } = sourceWith({
      [MERGED_PULLS]: { ...searchReply([]) },
      [OPEN_PULLS]: searchReply([]),
    });

    expect(await source.lastMergedAt("product-app-flags")).toBe("none");
  });

  it("answers unknown for the last merge when a page the search did not return could hold a later merge", async () => {
    const { source } = sourceWith({
      [MERGED_PULLS]: {
        ...searchReply(
          [
            pullNode("Refs #7165", {
              mergedAt: "2026-12-10T12:00:00Z",
              updatedAt: "2026-12-11T00:00:00Z",
            }),
          ],
          true,
        ),
      },
      [OPEN_PULLS]: searchReply([]),
      [ISSUE_LABELS]: issuesReply({ 7165: ["tier:now-1"] }),
    });

    expect(await source.lastMergedAt("tier:now-1")).toBeNull();
  });
});
