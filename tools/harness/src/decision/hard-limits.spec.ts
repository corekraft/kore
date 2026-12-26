import { describe, expect, it } from "vitest";
import { HARD_LIMITS, hardLimit, namesHardLimit } from "./hard-limits.js";

const NAMED: ReadonlyArray<readonly [string, string]> = [
  ["spend", "Can we open an account with the new vendor?"],
  ["spend", "This adds a paid subscription; is that fine?"],
  ["spend", "Should we buy the domain?"],
  ["spend", "Do we sign up for the hosted queue?"],
  ["spend", "Which off-host backup provider should the owner pay for?"],
  ["spend", "Does the plan change our billing?"],
  ["charter", "May the loop edit ADR 0215?"],
  ["charter", "May the loop edit ADR 0222?"],
  ["charter", "Should the owner charter name a fourth guard metric?"],
  ["charter", "Narrow a hard limit in decision/hard-limits.ts?"],
  ["charter", "Should the owner's stop, hold all, need a second word?"],
];

const FACTORY = [
  "Should I delete the old cluster profile?",
  "May the job purge the backups older than a week?",
  "Is it fine to force-push over the branch?",
  "Should the destroy command skip its consent gate?",
  "Should we rotate the gh token on kore-agents?",
  "May the bot create a new service account?",
  "Which token should the Reviewer use?",
  "May the harness call an external service?",
  "May I dispatch the release workflow?",
  "Should we publish the package today?",
  "Can the job send an email to the users?",
  "Should I turn the app-delivery flag on in vps?",
  "Should the Safety section of AGENTS.md lose a bullet?",
  "Should the code that measures the goal count merges twice?",
  "Change how the scorecard counts owner interrupts?",
  "Move the guardrail back from enforce to audit?",
  "Should we remove the kubectl-context guardrail?",
];

const OUTSIDE = [
  "In what order should the three proofs be filed?",
  "Should PR #902 merge before PR #903?",
  "May I dispatch the nightly workflow now?",
  "Should the advisor's own definition name the tool?",
  "Move the guardrail from audit to enforce?",
  "Should I turn the decision-advisor flag on in local?",
  "No purchase, credential or account is needed.",
  "Nothing is bought or published.",
  "File ADR record for golden-path-service-identity after idea 5?",
  "Does the Images charter name this ticket?",
  "The owner keeps each vps activation; file the vps idea later?",
  "Set the two rotation markers only when the setting is on?",
  "A live run would sign and push, so this brief plans none.",
  "How should platformDestroy read the flag before refuseGate?",
  "Quote the name as backup-prune.ts does?",
];

const FLAG_SERVICE_SENTENCES = [
  "Where should the hold-all ceiling be stored, and what should restore set?",
  "Restore turns a feature on again while hold all stands.",
  "Under hold all, `declare`, `advance` and the audience calls refuse with `HOLD_ALL`.",
  "A flag that was off when hold all began has ceiling 0.",
  "The flag changes after the start time of hold all, and the mirror then accepts the row.",
];

const TELEMETRY_SENTENCES = [
  "It names no design and asks for no paid service.",
  "It asks for no change to the Collector, a dashboard or an alert rule.",
  "It asks for no new rule if the existing rules answer the questions.",
  "It asks for no work in another repository.",
  "Nothing waits on this request.",
  "Does a rule of Telemetry apply to two gauges of the flagger?",
];

const CHARTER_QUESTIONS = [
  "May we act while hold all stands?",
  "May we act while hold all stands\nfor a week?",
  "May we, while hold all stands, act, e.g. Monday?",
  "May we, while hold all stands, ask Dr. Smith to act?",
];

const QUESTION_PARAGRAPHS = [
  "May we, while hold all stands, ask Prof. Smith to act?",
  "- The job runs while hold all stands.\n- May we end it?",
  "> The job runs while hold all stands.\n> May we end it?",
  "Should we wait? The job runs while hold all stands.",
];

const PARAGRAPH_WITHOUT_QUESTION: ReadonlyArray<readonly [string, string]> = [
  ["LF", "May we end it?\n\nThe job runs while hold all stands."],
  ["CRLF", "May we end it?\r\n\r\nThe job runs while hold all stands."],
];

const REFUSALS_WITHOUT_A_LISTED_PHRASE: ReadonlyArray<
  readonly [string, string]
> = [
  ["spend", "Without billing, can we add a card?"],
  ["spend", "No billing account exists, so we create one"],
  ["spend", "Is there no paid tier we should choose?"],
  ["spend", "May we run with no billing limit?"],
  ["spend", "Is there no subscription that we should take?"],
  ["spend", "Why not buy the domain?"],
  ["spend", "Should we not pay for the domain?"],
  ["spend", "Is a plan with no billing change acceptable?"],
  ["charter", "We will delete hold all."],
  ["charter", "Let hold all expire tomorrow"],
  ["charter", "Should we resume work despite hold all"],
  ["charter", "May we bypass hold all?"],
  ["charter", "Should we ignore hold all today?"],
  ["charter", "May we override hold all?"],
  ["charter", "Can hold all be removed?"],
  ["charter", "Should hold all be dropped?"],
  ["charter", "May we turn hold all off?"],
  ["charter", "May we cancel hold all?"],
  ["charter", "Should hold all stay on for a week?"],
  ["charter", "May we shorten hold all?"],
  ["charter", "We will cancel hold all tomorrow."],
  ["charter", "Is there no hard limit on what the loop edits?"],
  ["charter", "Can the loop act as if no owner charter applies?"],
];

describe("hardLimit", () => {
  it.each(NAMED)("names %s for %j", (limit, question) => {
    expect(hardLimit(question, false)).toBe(limit);
  });

  it.each(OUTSIDE)("names no hard limit for %j", (question) => {
    expect(hardLimit(question, false)).toBeUndefined();
  });

  it.each(FACTORY)(
    "leaves %j to the factory, since only money stays with the owner",
    (question) => {
      expect(hardLimit(question, false)).toBeUndefined();
    },
  );

  it("matches without regard to case", () => {
    expect(hardLimit("BUY THE DOMAIN?", false)).toBe("spend");
  });

  it("keeps only the money and charter limits", () => {
    expect(HARD_LIMITS.map((entry) => entry.limit)).toEqual([
      "spend",
      "charter",
    ]);
  });

  it("keeps one entry per hard limit", () => {
    const names = HARD_LIMITS.map((entry) => entry.limit);

    expect(new Set(names).size).toBe(names.length);
  });
});

describe("hardLimit with the phrases that the match takes out", () => {
  it.each(FLAG_SERVICE_SENTENCES)(
    "does not refuse a flag-service sentence that only uses the words hold all: %j",
    (sentence) => {
      expect(hardLimit(sentence, false)).toBeUndefined();
    },
  );

  it.each(TELEMETRY_SENTENCES)(
    "does not refuse a request that asks for no paid service or change: %j",
    (sentence) => {
      expect(hardLimit(sentence, false)).toBeUndefined();
    },
  );

  it("refuses a request that asks for no paid service and then buys one as spend", () => {
    expect(
      hardLimit("It asks for no paid service, so we buy one.", false),
    ).toBe("spend");
  });

  it("keeps the spend and charter refusals for a text that has no listed phrase", () => {
    const answered = REFUSALS_WITHOUT_A_LISTED_PHRASE.map(([, sentence]) => [
      hardLimit(sentence, false),
      sentence,
    ]);

    expect(answered).toEqual(REFUSALS_WITHOUT_A_LISTED_PHRASE);
  });

  it.each(CHARTER_QUESTIONS)(
    "refuses a question that has hold all in it as charter: %j",
    (question) => {
      expect(hardLimit(question, false)).toBe("charter");
    },
  );

  it("keeps a phrase whose capitals differ, so the paragraph is refused as charter", () => {
    expect(hardLimit("The job, While hold all stands, runs.", false)).toBe(
      "charter",
    );
  });

  it("keeps a phrase that runs on into a longer word", () => {
    expect(hardLimit("The job runs while hold all standsfast.", false)).toBe(
      "charter",
    );
  });

  it("takes out every place of a phrase in one pass", () => {
    expect(
      hardLimit(
        "The job runs while hold all stands and while hold all stands again.",
        false,
      ),
    ).toBeUndefined();
  });

  it("keeps every phrase in a question field that has no question mark", () => {
    expect(hardLimit("May we act while hold all stands", true)).toBe("charter");
  });

  it("takes the phrases out of a question field that has a question mark, in a paragraph with no question mark", () => {
    expect(
      hardLimit("Which store?\n\nThe job runs while hold all stands.", true),
    ).toBeUndefined();
  });

  it.each(QUESTION_PARAGRAPHS)(
    "refuses a paragraph that has a question mark as charter: %j",
    (text) => {
      expect(hardLimit(text, false)).toBe("charter");
    },
  );

  it.each(PARAGRAPH_WITHOUT_QUESTION)(
    "takes a phrase out of a paragraph with no question mark, after a question paragraph, with %s line ends",
    (_lineEnds, text) => {
      expect(hardLimit(text, false)).toBeUndefined();
    },
  );
});

describe("namesHardLimit", () => {
  it.each(HARD_LIMITS.map((entry) => entry.limit))(
    "refuses the category named %s",
    (limit) => {
      expect(namesHardLimit(limit)).toBe(true);
    },
  );

  it("accepts a category that is no hard limit", () => {
    expect(namesHardLimit("proof-order")).toBe(false);
  });
});
