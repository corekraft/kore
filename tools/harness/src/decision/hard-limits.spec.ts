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
