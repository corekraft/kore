import { describe, expect, it } from "vitest";
import { readIdea, type IdeaSource } from "./idea-reader.js";

const READY = "ready-for-agent";

function issue(...labels: string[]): IdeaSource["issue"] {
  return { labels: [READY, ...labels] };
}

describe("readIdea gives each idea one glance stage and state", () => {
  it("reads an idea with no issue as refine and queued", () => {
    expect(readIdea({ issue: null, pulls: [] })).toEqual({
      stage: "refine",
      state: "queued",
    });
  });

  it("reads an issue without the ready-for-agent label as refine and queued", () => {
    expect(
      readIdea({ issue: { labels: ["needs-triage"] }, pulls: [] }),
    ).toEqual({ stage: "refine", state: "queued" });
  });

  it("reads an issue labelled needs-info as refine and queued", () => {
    expect(readIdea({ issue: { labels: ["needs-info"] }, pulls: [] })).toEqual({
      stage: "refine",
      state: "queued",
    });
  });

  it("reads a ready-for-agent issue with no pull request as approved and queued", () => {
    expect(readIdea({ issue: issue(), pulls: [] })).toEqual({
      stage: "approved",
      state: "queued",
    });
  });

  it("reads a ready-for-agent issue with an open pull request as building", () => {
    expect(readIdea({ issue: issue(), pulls: [{ state: "open" }] })).toEqual({
      stage: "building",
      state: "building",
    });
  });

  it("reads a merged pull request with no outcome label as merged and merged-unproven", () => {
    expect(readIdea({ issue: issue(), pulls: [{ state: "merged" }] })).toEqual({
      stage: "merged",
      state: "merged-unproven",
    });
  });

  it("reads an outcome label as outcome, with the state its result names", () => {
    const cases: [string, string][] = [
      ["outcome:confirmed", "worked"],
      ["outcome:refuted", "did-not-work"],
      ["outcome:inconclusive", "unclear"],
    ];
    for (const [label, state] of cases) {
      expect(
        readIdea({ issue: issue(label), pulls: [{ state: "merged" }] }),
      ).toEqual({ stage: "outcome", state });
    }
  });
});

describe("readIdea ranks the facts it is given", () => {
  it("reads a closed pull request that was never merged as approved", () => {
    expect(readIdea({ issue: issue(), pulls: [{ state: "closed" }] })).toEqual({
      stage: "approved",
      state: "queued",
    });
  });

  it("reads a merged pull request ahead of an open one", () => {
    expect(
      readIdea({
        issue: issue(),
        pulls: [{ state: "open" }, { state: "merged" }],
      }),
    ).toEqual({ stage: "merged", state: "merged-unproven" });
  });

  it("reads an outcome label ahead of a merged pull request", () => {
    expect(
      readIdea({
        issue: issue("outcome:confirmed"),
        pulls: [{ state: "merged" }],
      }),
    ).toEqual({ stage: "outcome", state: "worked" });
  });
});
