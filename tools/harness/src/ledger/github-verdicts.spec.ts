// The advisor's real-or-false verdict on each would-refuse (#2406), read from its decision comment.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSender, type Sender } from "../sender/index.js";
import { verdictEvents } from "./github-verdicts.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  when: (value: unknown) => (typeof value === "string" ? value : undefined),
}));
vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));

const AT = "2026-11-29T23:29:29Z";

const ADVISOR: Sender = {
  command: "decision make",
  session: { role: "advisor", name: "issue-2212-verdicts" },
};

/** A decision comment as decision make posts it, under its sender line. */
const verdict = (
  question: string,
  decision: string,
  category = "evidence-verdict",
) =>
  `sender: advisor issue-2212-verdicts (decision make)\nDecision (${category})\n\nQuestion: ${question}\n\nDecision: ${decision}`;

const FALSE_2397 = verdict(
  "Was the evidence.would-refuse on PR #2397 at head 995ea18e (evidence-missing) real or false?",
  "FALSE: the Evidence section at 995ea18e was complete.",
);
const REAL_2151 = verdict(
  "Was the evidence.would-refuse on PR #2151 at head b597af39 (evidence-missing) real or false?",
  "REAL: the body has never had an Evidence section.",
);

const comment = (id: number, body: string, at = AT) => ({
  id,
  body,
  created_at: at,
});

beforeEach(() => {
  vi.mocked(readSender).mockReturnValue(ADVISOR);
});

describe("verdictEvents: the advisor's verdicts on would-refuse events", () => {
  it("records a FALSE verdict with the PR and head its question names, and the comment's time", () => {
    expect(verdictEvents([comment(7, FALSE_2397)])).toEqual([
      {
        id: "github:evidence.verdict:7",
        source: "github",
        kind: "evidence.verdict",
        occurredAt: AT,
        number: 2397,
        head: "995ea18e",
        label: "false",
      },
    ]);
  });

  it("records a REAL verdict as real", () => {
    expect(verdictEvents([comment(8, REAL_2151)])).toMatchObject([
      { number: 2151, head: "b597af39", label: "real" },
    ]);
  });

  it("keeps no text of the question or the reasoning", () => {
    const [event] = verdictEvents([comment(7, FALSE_2397)]);

    expect(JSON.stringify(event)).not.toMatch(/Evidence section|Question/);
  });

  it("skips a decision of any other category, whose text is not a verdict", () => {
    const other = verdict(
      "Was the evidence.would-refuse on PR #2397 at head 995ea18e real or false?",
      "FALSE: wrong category.",
      "design",
    );

    expect(verdictEvents([comment(7, other)])).toEqual([]);
  });

  it("skips a comment not posted by an advisor's decision make, since only the advisor judges", () => {
    vi.mocked(readSender).mockReturnValue({
      command: "decision make",
      session: { role: "writer", name: "fix-x" },
    });

    expect(verdictEvents([comment(7, FALSE_2397)])).toEqual([]);
  });

  it("skips a comment with no sender line", () => {
    vi.mocked(readSender).mockReturnValue(undefined);

    expect(verdictEvents([comment(7, FALSE_2397)])).toEqual([]);
  });

  it("skips a verdict whose decision starts with neither REAL: nor FALSE:", () => {
    const unsure = verdict(
      "Was the evidence.would-refuse on PR #2397 at head 995ea18e real or false?",
      "Unclear: the body was edited at the same second.",
    );

    expect(verdictEvents([comment(7, unsure)])).toEqual([]);
  });

  it("skips a verdict whose question names no PR and head, since it cannot be paired", () => {
    const unnamed = verdict(
      "Was the latest would-refuse real or false?",
      "FALSE: no.",
    );

    expect(verdictEvents([comment(7, unnamed)])).toEqual([]);
  });

  it("skips a comment with no creation time", () => {
    expect(verdictEvents([{ id: 7, body: FALSE_2397 }])).toEqual([]);
  });

  it("records one event per verdict comment, in the order given", () => {
    expect(
      verdictEvents([comment(7, FALSE_2397), comment(8, REAL_2151)]).map(
        (e) => e.number,
      ),
    ).toEqual([2397, 2151]);
  });
});
