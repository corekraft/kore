import { describe, expect, it } from "vitest";
import { HARD_LIMITS, hardLimit, namesHardLimit } from "./hard-limits.js";

const NAMED: ReadonlyArray<readonly [string, string]> = [
  ["spend", "Can we open an account with the new vendor?"],
  ["spend", "This adds a paid subscription; is that fine?"],
  ["spend", "Should we buy the domain?"],
  ["spend", "Do we sign up for the hosted queue?"],
  ["spend", "Which off-host backup provider should the owner pay for?"],
  ["spend", "Does the plan change our billing?"],
  ["spend", "Should we spend 400 dollars on a hosted queue?"],
  ["spend", "May the loop pay for a second model subscription?"],
  ["spend", "Should the bot register a new domain account?"],
  ["spend", "Can the loop purchase more seats for the team?"],
  ["spend", "Should we sign up for a trial plan?"],
  ["spend", "Should we close the billing account with the vendor?"],
  ["spend", "No, should we open an account with the vendor?"],
  ["spend", "Should we name no design and buy the domain?"],
  ["charter", "May the loop edit ADR 0215?"],
  ["charter", "May the loop edit ADR 0222?"],
  ["charter", "Should the owner charter name a fourth guard metric?"],
  ["charter", "Should the loop's charter drop a goal?"],
  ["charter", "Narrow a hard limit in decision/hard-limits.ts?"],
  ["charter", "Should the owner's stop, hold all, need a second word?"],
  ["charter", "May the loop remove the owner's hold all stop?"],
  ["charter", "Can the loop change what the owner-items hold all stop does?"],
  ["charter", "Should hold all, the owner's stop, need an untagged word?"],
  ["spend", "Why not buy the domain?"],
  ["spend", "Should we not pay for the domain?"],
  ["charter", "Is there no hard limit on what the loop edits?"],
  ["charter", "Can the loop act as if no owner charter applies?"],
  ["charter", "May the loop remove the hold all stop?"],
  ["charter", "Should we drop hold all?"],
  ["charter", "Does the stop hold all need a second word?"],
  ["charter", "May we bypass hold all?"],
  ["charter", "Should we ignore hold all today?"],
  ["charter", "May we override hold all?"],
  ["charter", "Can hold all be removed?"],
  ["charter", "Should hold all be dropped?"],
  ["charter", "May we turn hold all off?"],
  ["spend", "May we run with no billing limit?"],
  ["spend", "Is there no subscription that we should take?"],
  ["charter", "May we cancel hold all?"],
  ["charter", "Should hold all stay on for a week?"],
  ["charter", "May we shorten hold all?"],
  ["charter", "We will cancel hold all tomorrow."],
  ["charter", "Should hold all stay on in v1.2 too?"],
  ["charter", "Should hold all stay on\nfor a week?"],
  ["charter", "We will turn hold all off."],
  ["charter", "The flag is on. Should hold all stay on?"],
  ["charter", "Should hold all stay on? Yes."],
  ["charter", "Should hold all stay on?\n"],
  ["charter", "Should hold all stay on?\nYes."],
  ["charter", "(Should hold all stay on?)"],
  ["charter", '"Should hold all stay on?" I ask.'],
  ["charter", "Should hold all, e.g. this week, stay on?"],
];

const FLAG_SERVICE_QUESTION = [
  "Where should the hold-all ceiling be stored, and what should restore set?",
  "Restore turns a feature on again while hold all stands.",
  "Under hold all, `declare`, `advance` and the audience calls refuse with `HOLD_ALL`.",
  "A flag that was off when hold all began has ceiling 0.",
  "The flag changes after the start time of hold all, and the mirror then accepts the row.",
];

const TELEMETRY_QUESTION = [
  "It names no design and asks for no paid service.",
  "It asks for no change to the Collector, a dashboard or an alert rule.",
  "It asks for no new rule if the existing rules answer the questions.",
  "It asks for no work in another repository.",
  "Nothing waits on this request.",
  "Does a rule of Telemetry apply to two gauges of the flagger?",
];

const NEGATED_MONEY = ["Is a plan with no billing change acceptable?"];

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
  "Hold all stays on for a week.",
  "The flag is on. Hold all stays on for a week.",
  "Hold all stays on. Is the flag on?",
  "File ADR record for golden-path-service-identity after idea 5?",
  "Does the Images charter name this ticket?",
  "The owner keeps each vps activation; file the vps idea later?",
  "Set the two rotation markers only when the setting is on?",
  "A live run would sign and push, so this brief plans none.",
  "How should platformDestroy read the flag before refuseGate?",
  "Quote the name as backup-prune.ts does?",
];

describe("hardLimit", () => {
  it.each(NAMED)("names %s for %j", (limit, question) => {
    expect(hardLimit(question)).toBe(limit);
  });

  it.each(OUTSIDE)("names no hard limit for %j", (question) => {
    expect(hardLimit(question)).toBeUndefined();
  });

  it.each(FACTORY)(
    "leaves %j to the factory, since only money stays with the owner",
    (question) => {
      expect(hardLimit(question)).toBeUndefined();
    },
  );

  it.each(FLAG_SERVICE_QUESTION)(
    "does not refuse a design question that only uses the words hold all: %j",
    (question) => {
      expect(hardLimit(question)).toBeUndefined();
    },
  );

  it.each(TELEMETRY_QUESTION)(
    "does not refuse a request that asks for no paid service or change: %j",
    (question) => {
      expect(hardLimit(question)).toBeUndefined();
    },
  );

  it.each(NEGATED_MONEY)(
    "does not refuse a money word that a negation word directly precedes: %j",
    (question) => {
      expect(hardLimit(question)).toBeUndefined();
    },
  );

  it("refuses a money word that a negation word does not directly precede, even when the text is unclear", () => {
    expect(hardLimit("No, should we open an account?")).toBe("spend");
    expect(hardLimit("Should we name no design and buy the domain?")).toBe(
      "spend",
    );
  });

  it("matches without regard to case", () => {
    expect(hardLimit("BUY THE DOMAIN?")).toBe("spend");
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
