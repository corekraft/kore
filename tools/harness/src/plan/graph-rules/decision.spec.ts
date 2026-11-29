import { describe, expect, it, vi } from "vitest";
import type { DecisionBrief } from "../../decision/index.js";
import { issue } from "../graph-support.js";
import { decisionFindings, type BriefParser } from "./decision.js";
import { graphOf, ticket } from "./rule-fixtures.js";

const BRIEF: DecisionBrief = {
  question: "Which domain?",
  category: "architecture",
  options: ["a", "b"],
  evidence: ["https://example.com/evidence"],
  recommendation: "a",
  tests: {
    flagOrNoChange: true,
    revertable: true,
    noExternalEffect: true,
    destroysNothing: true,
  },
  reversibility: "none tried, it is a one-way door",
  unblocks: [3],
  default: { kind: "none" },
};

const issues = [
  issue({ number: 2, labels: ["shape:decision"], body: "the body of 2" }),
  issue({ number: 3, labels: ["shape:impl"], body: "the body of 3" }),
];

describe("decision rule: a decision carries a brief", () => {
  it("passes a decision whose brief parses", () => {
    const parse = vi.fn<BriefParser>(() => ({ brief: BRIEF }));
    const graph = graphOf([ticket(2, { shape: "decision" })], []);
    expect(decisionFindings(graph, issues, parse)).toEqual([]);
  });

  it("names a decision whose brief is missing fields, and says how to fix each", () => {
    const parse = vi.fn<BriefParser>(() => ({
      missing: [
        {
          field: "question",
          reason:
            'its heading "Question" is absent from the body; add the "### Question" section',
        },
        {
          field: "options",
          reason: "it lists no option; put each one on its own line",
        },
      ],
    }));
    const found = decisionFindings(
      graphOf([ticket(2, { shape: "decision" })], []),
      issues,
      parse,
    );
    expect(found).toEqual([
      expect.objectContaining({
        rule: "decision",
        severity: "error",
        issue: 2,
      }),
    ]);
    expect(found[0]?.message).toContain(
      "#2 is a decision without a usable brief",
    );
    expect(found[0]?.message).toContain("2 fields");
    expect(found[0]?.fix).toContain('question: its heading "Question"');
    expect(found[0]?.fix).toContain("options: it lists no option");
  });

  it("reads the brief of each open decision from its own body", () => {
    const parse = vi.fn<BriefParser>(() => ({ brief: BRIEF }));
    decisionFindings(
      graphOf([ticket(2, { shape: "decision" })], []),
      issues,
      parse,
    );
    expect(parse).toHaveBeenCalledWith("the body of 2");
  });

  it("does not read a brief for a ticket that is not a decision", () => {
    const parse = vi.fn<BriefParser>(() => ({ brief: BRIEF }));
    decisionFindings(
      graphOf([ticket(3, { shape: "impl" })], []),
      issues,
      parse,
    );
    expect(parse).not.toHaveBeenCalled();
  });

  it("leaves a closed decision alone, since it no longer waits on an owner", () => {
    const parse = vi.fn<BriefParser>(() => ({ brief: BRIEF }));
    decisionFindings(
      graphOf([ticket(2, { shape: "decision", state: "closed" })], []),
      issues,
      parse,
    );
    expect(parse).not.toHaveBeenCalled();
  });
});
