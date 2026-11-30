import { describe, expect, it } from "vitest";
import { lineOf, type Reported } from "./decision-answer-lines.js";

const URL = "https://github.com/corekraft/kore/issues/12#issuecomment-1";
const COMMENT =
  "sender: the main session (decision answer)\nAnswered: approve.";
const REJECT_COMMENT =
  "sender: the main session (decision answer)\nRejected: the decision closes as not planned.\nAffected, not unblocked: none.\nSent to triage: #13.";

describe("lineOf prints an approve or option close as completed", () => {
  it("names the comment's URL after the closed issue", () => {
    const report: Reported = {
      issue: 12,
      outcome: "closed",
      closedAs: "completed",
      comment: COMMENT,
      commentUrl: URL,
      dependents: [13],
      ready: [14],
      triaged: [],
    };

    expect(lineOf(report)).toBe(`Closed #12: ${URL}`);
  });

  it("says nothing new was posted when the answer was already on the issue", () => {
    const report: Reported = {
      issue: 12,
      outcome: "closed",
      closedAs: "completed",
      comment: null,
      commentUrl: null,
      dependents: [],
      ready: [],
      triaged: [],
    };

    expect(lineOf(report)).toBe(
      "Closed #12: already answered, so nothing new was posted.",
    );
  });

  it("says what a dry run would post, and that an already answered one would post nothing", () => {
    const posting: Reported = {
      issue: 12,
      outcome: "would-close",
      closedAs: "completed",
      comment: COMMENT,
      dependents: [],
      ready: [],
      triaged: [],
    };
    const answered: Reported = { ...posting, comment: null };

    expect(lineOf(posting)).toBe(`Would close #12, posting:\n${COMMENT}`);
    expect(lineOf(answered)).toBe(
      "Would close #12: already answered, so nothing would be posted.",
    );
  });
});

describe("lineOf prints a reject as not planned, and names the dependents sent to triage", () => {
  it("names the closed issue as not planned, its URL, and the triage line", () => {
    const report: Reported = {
      issue: 12,
      outcome: "closed",
      closedAs: "not planned",
      comment: REJECT_COMMENT,
      commentUrl: URL,
      dependents: [],
      ready: [],
      triaged: [13, 14],
    };

    expect(lineOf(report)).toBe(
      `Closed #12 as not planned: ${URL}\nSent to triage: #13, #14.`,
    );
  });

  it("omits the triage line when a reject sent no dependent to triage", () => {
    const report: Reported = {
      issue: 12,
      outcome: "closed",
      closedAs: "not planned",
      comment: REJECT_COMMENT,
      commentUrl: URL,
      dependents: [],
      ready: [],
      triaged: [],
    };

    expect(lineOf(report)).toBe(`Closed #12 as not planned: ${URL}`);
  });

  it("a dry run of an already answered reject says so, and still names who would be sent to triage", () => {
    const report: Reported = {
      issue: 12,
      outcome: "would-close",
      closedAs: "not planned",
      comment: null,
      dependents: [],
      ready: [],
      triaged: [13],
    };

    expect(lineOf(report)).toBe(
      "Would close #12 as not planned: already answered, so nothing would be posted.\nSent to triage: #13.",
    );
  });

  it("a dry run of a reject with a comment prints the comment, which already names the triage", () => {
    const report: Reported = {
      issue: 12,
      outcome: "would-close",
      closedAs: "not planned",
      comment: REJECT_COMMENT,
      dependents: [],
      ready: [],
      triaged: [13],
    };

    expect(lineOf(report)).toBe(
      `Would close #12 as not planned, posting:\n${REJECT_COMMENT}`,
    );
  });
});

describe("lineOf prints the reply that did not close and the refusal, by number", () => {
  it("prints a not-handled reply with its message", () => {
    expect(
      lineOf({
        issue: 15,
        outcome: "not-handled",
        message:
          "Not handled yet: the owner's hold reply on #15 closes nothing.",
      }),
    ).toBe(
      "#15: Not handled yet: the owner's hold reply on #15 closes nothing.",
    );
  });

  it("prints a refusal with its reason", () => {
    expect(
      lineOf({
        issue: 16,
        outcome: "refused",
        reason: "The reply names option C, which is not one of #16's options.",
      }),
    ).toBe("#16: The reply names option C, which is not one of #16's options.");
  });
});

const PAUSE_MESSAGE =
  "#17 is paused: its default waits until the owner's next reply that is not a question.";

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
