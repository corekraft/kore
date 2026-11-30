import { describe, expect, it } from "vitest";
import { lineOf, type Reported } from "./decision-answer-lines.js";

const URL = "https://github.com/corekraft/kore/issues/12#issuecomment-1";
const COMMENT =
  "sender: the main session (decision answer)\nAnswered: approve.";
const REJECT_COMMENT =
  "sender: the main session (decision answer)\nRejected: the decision closes as not planned.\nAffected, not unblocked: none.\nSent to triage: #13.";

/** The labels a reject sent to triage gets: needs-triage added and ready-for-agent removed. */
const TRIAGE = {
  triageAdd: ["needs-triage"],
  triageRemove: ["ready-for-agent"],
};
const NO_TRIAGE = { triageAdd: [], triageRemove: [] };

describe("lineOf says a rerun found its researcher already running, and starts none", () => {
  it("names the researcher and the decision, and says no second researcher was started", () => {
    const report: Reported = {
      issue: 2300,
      outcome: "already-spawned",
      name: "reading-2300-1764410405",
      reason: "one researcher reads the owner's reply back",
      closed: false,
    };

    expect(lineOf(report)).toBe(
      "Already spawned reading-2300-1764410405 for #2300: its session is still open, so no second researcher was started. Nothing closes until its reading is posted.",
    );
  });

  it("says a closed researcher posted no reading, so none was started again and the lead has to act", () => {
    const report: Reported = {
      issue: 2300,
      outcome: "already-spawned",
      name: "reading-2300-1764410405",
      reason: "one researcher reads the owner's reply back",
      closed: true,
    };

    expect(lineOf(report)).toBe(
      "Already spawned reading-2300-1764410405 for #2300: its session has closed without posting a reading, so no researcher was started again. The lead has to act: read that session, and nothing closes until a reading is posted.",
    );
  });
});

describe("lineOf says a spawn on a paused decision lifts its pause, in text", () => {
  const SPAWN_LINE =
    "to read back the owner's reply on #2300: it posts its reading with decision post reading, and nothing closes until then.";

  it("says a live spawn that lifted a paused decision's pause names decision:paused as removed", () => {
    const report: Reported = {
      issue: 2300,
      outcome: "spawned",
      name: "reading-2300-1764410405",
      reason: "one researcher reads the owner's reply back",
      remove: ["decision:paused"],
    };

    expect(lineOf(report)).toBe(
      `Spawned reading-2300-1764410405 ${SPAWN_LINE} Its pause is lifted: decision:paused removed.`,
    );
  });

  it("says a dry run of a spawn on a paused decision names decision:paused as would be removed, and that its pause would be lifted", () => {
    const report: Reported = {
      issue: 2300,
      outcome: "would-spawn",
      name: "reading-2300-1764410405",
      reason: "one researcher reads the owner's reply back",
      remove: ["decision:paused"],
    };

    expect(lineOf(report)).toBe(
      `Would spawn reading-2300-1764410405 ${SPAWN_LINE} Its pause would be lifted: decision:paused would be removed.`,
    );
  });

  it("says a spawn on a decision that is not paused lifts no pause, so its line names none", () => {
    const report: Reported = {
      issue: 2300,
      outcome: "spawned",
      name: "reading-2300-1764410405",
      reason: "one researcher reads the owner's reply back",
      remove: [],
    };

    expect(lineOf(report)).toBe(
      `Spawned reading-2300-1764410405 ${SPAWN_LINE}`,
    );
  });
});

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
      remove: [],
      ...NO_TRIAGE,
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
      remove: [],
      ...NO_TRIAGE,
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
      remove: [],
      ...NO_TRIAGE,
    };
    const answered: Reported = { ...posting, comment: null };

    expect(lineOf(posting)).toBe(`Would close #12, posting:\n${COMMENT}`);
    expect(lineOf(answered)).toBe(
      "Would close #12: already answered, so nothing would be posted.",
    );
  });
});

describe("lineOf names the decision:paused label a close lifts, real and dry", () => {
  it("names decision:paused as removed when a paused decision's close lifts its pause", () => {
    const report: Reported = {
      issue: 12,
      outcome: "closed",
      closedAs: "completed",
      comment: COMMENT,
      commentUrl: URL,
      dependents: [],
      ready: [],
      triaged: [],
      remove: ["decision:paused"],
      ...NO_TRIAGE,
    };

    expect(lineOf(report)).toBe(`Closed #12 (decision:paused removed): ${URL}`);
  });

  it("names decision:paused as would be removed in a dry run of a paused close, with the comment it would post", () => {
    const posting: Reported = {
      issue: 12,
      outcome: "would-close",
      closedAs: "completed",
      comment: COMMENT,
      dependents: [],
      ready: [],
      triaged: [],
      remove: ["decision:paused"],
      ...NO_TRIAGE,
    };
    const answered: Reported = { ...posting, comment: null };

    expect(lineOf(posting)).toBe(
      `Would close #12 (decision:paused would be removed), posting:\n${COMMENT}`,
    );
    expect(lineOf(answered)).toBe(
      "Would close #12 (decision:paused would be removed): already answered, so nothing would be posted.",
    );
  });
});

describe("lineOf prints a reject's triage line with the labels each sent issue gets", () => {
  it("names the closed issue as not planned, its URL, and the triage line with the labels each sent issue gets", () => {
    const report: Reported = {
      issue: 12,
      outcome: "closed",
      closedAs: "not planned",
      comment: REJECT_COMMENT,
      commentUrl: URL,
      dependents: [],
      ready: [],
      triaged: [13, 14],
      remove: [],
      ...TRIAGE,
    };

    expect(lineOf(report)).toBe(
      `Closed #12 as not planned: ${URL}\nSent to triage: #13, #14 (needs-triage added, ready-for-agent removed).`,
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
      remove: [],
      ...NO_TRIAGE,
    };

    expect(lineOf(report)).toBe(`Closed #12 as not planned: ${URL}`);
  });

  it("names decision:paused removed and the triage labels when a paused reject closes", () => {
    const report: Reported = {
      issue: 12,
      outcome: "closed",
      closedAs: "not planned",
      comment: REJECT_COMMENT,
      commentUrl: URL,
      dependents: [],
      ready: [],
      triaged: [13],
      remove: ["decision:paused"],
      ...TRIAGE,
    };

    expect(lineOf(report)).toBe(
      `Closed #12 as not planned (decision:paused removed): ${URL}\nSent to triage: #13 (needs-triage added, ready-for-agent removed).`,
    );
  });
});

describe("lineOf names the triage labels a dry run of a reject would change", () => {
  it("a dry run of an already answered reject says so, and names the triage labels it would change", () => {
    const report: Reported = {
      issue: 12,
      outcome: "would-close",
      closedAs: "not planned",
      comment: null,
      dependents: [],
      ready: [],
      triaged: [13],
      remove: [],
      ...TRIAGE,
    };

    expect(lineOf(report)).toBe(
      "Would close #12 as not planned: already answered, so nothing would be posted.\nWould send to triage: #13 (needs-triage would be added, ready-for-agent would be removed).",
    );
  });

  it("a dry run of a reject with a comment names the triage labels beside the comment, and the pause it would lift", () => {
    const report: Reported = {
      issue: 12,
      outcome: "would-close",
      closedAs: "not planned",
      comment: REJECT_COMMENT,
      dependents: [],
      ready: [],
      triaged: [13],
      remove: ["decision:paused"],
      ...TRIAGE,
    };

    expect(lineOf(report)).toBe(
      `Would close #12 as not planned (decision:paused would be removed), posting:\n${REJECT_COMMENT}\nWould send to triage: #13 (needs-triage would be added, ready-for-agent would be removed).`,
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
