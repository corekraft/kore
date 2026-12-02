import { describe, expect, it } from "vitest";
import { lineOf } from "./decision-answer-lines.js";

// The text of a label action: a labelled decision's message with its comment's URL, and a dry run's
// would-label line. Beside decision-answer-lines.spec.ts, which holds the close and reject text.

const URL = "https://github.com/corekraft/kore/issues/12#issuecomment-1";
const REJECT_COMMENT =
  "sender: the main session (decision answer)\nRejected: the decision closes as not planned.\nAffected, not unblocked: none.\nSent to triage: #13.";

const PAUSE_MESSAGE =
  "#17 gets decision:paused: its default waits until the owner's next reply that is not a question.";

describe("lineOf prints a label action as the message it carries, with the comment's URL when it posted one", () => {
  it("prints a labelled decision's message, and names the comment it posted", () => {
    expect(
      lineOf({
        issue: 17,
        outcome: "labelled",
        message: PAUSE_MESSAGE,
        add: ["decision:paused"],
        remove: [],
        commentUrl: URL,
      }),
    ).toBe(`${PAUSE_MESSAGE} ${URL}`);
  });

  it("prints a labelled decision that posted no comment as the message alone", () => {
    expect(
      lineOf({
        issue: 17,
        outcome: "labelled",
        message: PAUSE_MESSAGE,
        add: ["decision:paused"],
        remove: [],
        commentUrl: null,
      }),
    ).toBe(PAUSE_MESSAGE);
  });
});

describe("lineOf prints a dry run's label action as a would-label line, never as a label already set", () => {
  it("starts a question's would-label line with Would label #N and names the label it would add, saying nothing is paused", () => {
    const line = lineOf({
      issue: 17,
      outcome: "would-label",
      add: ["decision:paused"],
      remove: [],
      comment: null,
      note: null,
    });

    expect(line).toBe("Would label #17: add decision:paused.");
    expect(line).not.toMatch(/is paused/);
  });

  it("names every label a hold would add and remove, with the comment it would post under it, and says nothing is held", () => {
    const line = lineOf({
      issue: 17,
      outcome: "would-label",
      add: ["decision:one-way-wait"],
      remove: ["decision:paused"],
      comment: REJECT_COMMENT,
      note: null,
    });

    expect(line).toBe(
      `Would label #17: add decision:one-way-wait, remove decision:paused.\nWould post:\n${REJECT_COMMENT}`,
    );
    expect(line).not.toMatch(/is a one-way wait|is held|is paused/);
  });

  it("carries the reply's not-handled note after the labels it would remove, when a paused decision's pause would lift", () => {
    const note =
      "Not handled yet: the owner's free-text reply on #17 closes nothing; only approve and option <X> close a decision.";

    expect(
      lineOf({
        issue: 17,
        outcome: "would-label",
        add: [],
        remove: ["decision:paused"],
        comment: null,
        note,
      }),
    ).toBe(`Would label #17: remove decision:paused. ${note}`);
  });

  it("says no label changes when the dry run would only post a comment", () => {
    expect(
      lineOf({
        issue: 17,
        outcome: "would-label",
        add: [],
        remove: [],
        comment: REJECT_COMMENT,
        note: null,
      }),
    ).toBe(
      `Would label #17: no label changes.\nWould post:\n${REJECT_COMMENT}`,
    );
  });
});
