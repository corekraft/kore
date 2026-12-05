import { describe, expect, it } from "vitest";
import { isPostedDefault, renderDefaultComment } from "./default-comment.js";

describe("renderDefaultComment", () => {
  it("says a would-default names its option, the audit flag, and the dependents and ready issues", () => {
    expect(
      renderDefaultComment({
        kind: "would-default",
        option: "A",
        off: "decision-default-on-silence",
        unblock: { dependents: [11, 12], ready: [11] },
      }),
    ).toBe(
      "Would default: option A, the recommendation on silence. Audit only: decision-default-on-silence is off, so the decision stays open and nothing is closed or relabelled.\nClosing it would transitively unblock 2 open issues: #11, #12. Directly ready: #11.",
    );
  });

  it("says a would-default audited by a check that is off names decision-two-way-check, not the default flag", () => {
    expect(
      renderDefaultComment({
        kind: "would-default",
        option: "A",
        off: "decision-two-way-check",
        unblock: { dependents: [], ready: [] },
      }),
    ).toBe(
      "Would default: option A, the recommendation on silence. Audit only: decision-default-on-silence is on, but decision-two-way-check is off, so the decision stays open and nothing is closed or relabelled.\nClosing it would transitively unblock no open issues.",
    );
  });

  it("says a defaulted decision is closed on its option, and names its dependents and ready issues", () => {
    expect(
      renderDefaultComment({
        kind: "defaulted",
        option: "B",
        unblock: { dependents: [21], ready: [21] },
      }),
    ).toBe(
      "Defaulted: option B, the recommendation on silence, after the silence period and a passing re-check against main. The decision is closed.\nIt transitively unblocks 1 open issue: #21. Directly ready: #21.",
    );
  });

  it("says a defaulted decision that unblocks nothing unblocks no open issues", () => {
    expect(
      renderDefaultComment({
        kind: "defaulted",
        option: "B",
        unblock: { dependents: [], ready: [] },
      }),
    ).toBe(
      "Defaulted: option B, the recommendation on silence, after the silence period and a passing re-check against main. The decision is closed.\nIt transitively unblocks no open issues.",
    );
  });

  it("lists each reason a one-way decision failed its re-check, and says it stays open with the one-way wait", () => {
    expect(
      renderDefaultComment({
        kind: "one-way",
        reasons: [
          "decision-two-way-check is off, so a two-way door routes one-way until it is activated",
          "the owner replied on #5 at 2026-12-01T00:00:00Z: option A",
        ],
      }),
    ).toBe(
      "Not defaulted: the re-check failed, so the decision stays open for the owner with decision:one-way-wait.\n- decision-two-way-check is off, so a two-way door routes one-way until it is activated\n- the owner replied on #5 at 2026-12-01T00:00:00Z: option A",
    );
  });
});

describe("renderDefaultComment for an unlabelled one-way decision", () => {
  it("says it stays open with no wait label, and takes its default once the reasons stop holding", () => {
    expect(
      renderDefaultComment({
        kind: "one-way-unlabelled",
        reasons: [
          "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it",
        ],
      }),
    ).toBe(
      "Not defaulted, unlabelled: the re-check failed, so the decision stays open for the owner, with no decision:one-way-wait label: it returns to its default, or to the advisor when the brief names none, once the reasons below no longer hold.\n- a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it",
    );
  });
});

describe("isPostedDefault tells an unlabelled one-way comment from a labelled one", () => {
  it("does not count an unlabelled comment as the labelled one, so a later labelled hand-over is still posted", () => {
    const posted = [
      renderDefaultComment({ kind: "one-way-unlabelled", reasons: ["doubt"] }),
    ];

    expect(isPostedDefault(posted, "one-way")).toBe(false);
    expect(isPostedDefault(posted, "one-way-unlabelled")).toBe(true);
  });
});

describe("isPostedDefault", () => {
  it("finds a would-default comment by a line that starts with its phrase, under any sender line", () => {
    const posted = [
      "sender: the main session (decision default)\nWould default: option A, the recommendation on silence.",
    ];

    expect(isPostedDefault(posted, "would-default")).toBe(true);
  });

  it("does not mistake a not-defaulted comment for a defaulted one", () => {
    const posted = [
      "sender: the main session (decision default)\nNot defaulted: the re-check failed, so the decision stays open for the owner with decision:one-way-wait.",
    ];

    expect(isPostedDefault(posted, "defaulted")).toBe(false);
    expect(isPostedDefault(posted, "one-way")).toBe(true);
  });

  it("is false when no comment carries the phrase, so a first run posts", () => {
    const posted = ["sender: the main session (gh issue comment)\nHello."];

    expect(isPostedDefault(posted, "would-default")).toBe(false);
    expect(isPostedDefault([], "defaulted")).toBe(false);
  });
});
