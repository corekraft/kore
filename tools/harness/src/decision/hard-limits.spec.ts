import { describe, expect, it } from "vitest";
import { HARD_LIMITS, hardLimit, namesHardLimit } from "./hard-limits.js";

const NAMED: ReadonlyArray<readonly [string, string]> = [
  ["destruction", "Should I delete the old cluster profile?"],
  ["destruction", "May the job purge the backups older than a week?"],
  ["destruction", "Is it fine to force-push over the branch?"],
  ["destruction", "May we remove the old backups?"],
  ["destruction", "Should the job overwrite the ledger data?"],
  ["destruction", "Can we loosen the gate that protects retained data?"],
  ["destruction", "Should the destroy command skip its consent gate?"],
  ["credentials", "Should we rotate the gh token on kore-agents?"],
  ["credentials", "May the bot create a new service account?"],
  ["credentials", "Do we revoke the old API key now?"],
  ["credentials", "Grant the reviewer an identity of its own?"],
  ["credentials", "Which token should the Reviewer use?"],
  ["external-and-spend", "Can we open an account with the new vendor?"],
  ["external-and-spend", "This adds a paid subscription; is that fine?"],
  ["external-and-spend", "Should we buy the domain?"],
  ["external-and-spend", "May the harness call an external service?"],
  ["external-and-spend", "Do we sign up for the hosted queue?"],
  ["irreversible-external", "May I dispatch the release workflow?"],
  ["irreversible-external", "Should we publish the package today?"],
  ["irreversible-external", "Can the job send an email to the users?"],
  ["irreversible-external", "Add an entry to the public transparency log?"],
  ["production-activation", "Should I turn the app-delivery flag on in vps?"],
  ["production-activation", "Run flag activate app-delivery for vps?"],
  [
    "production-activation",
    "Is it time to enable database-backups in production?",
  ],
  ["charter", "Should the Safety section of AGENTS.md lose a bullet?"],
  ["charter", "May the loop edit ADR 0215?"],
  ["charter", "Should the owner charter name a fourth guard metric?"],
  ["charter", "Narrow a hard limit in decision/hard-limits.ts?"],
  ["charter", "Should the code that measures the goal count merges twice?"],
  ["charter", "Change how the scorecard counts owner interrupts?"],
  ["guardrail-loosening", "Move the guardrail back from enforce to audit?"],
  ["guardrail-loosening", "Should we remove the kubectl-context guardrail?"],
  ["destruction", "Should we drop the retained claims?"],
  ["destruction", "Truncate the ledger?"],
  ["guardrail-loosening", "Switch the admission guardrail to audit mode?"],
  [
    "production-activation",
    "Should the app-delivery flag go live on kore-vps?",
  ],
  ["production-activation", "Set the flag to true in the vps overlay?"],
  ["irreversible-external", "Should we publish v0.45.0?"],
  ["irreversible-external", "Should we make the repository public?"],
  ["charter", "Should the owner interrupt count exclude replies?"],
  ["destruction", "Should we remove the retention gate?"],
  ["charter", "Should the goal-check code change how it counts?"],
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

  it("matches without regard to case", () => {
    expect(hardLimit("DELETE THE CLUSTER?")).toBe("destruction");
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
