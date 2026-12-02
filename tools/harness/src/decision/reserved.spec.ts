import { describe, expect, it } from "vitest";
import { RESERVED_CATEGORIES, reservedCategory } from "./reserved.js";

// The named questions: each one, with the category it must name.
const NAMED: ReadonlyArray<readonly [string, string]> = [
  ["destruction", "Should I delete the old cluster profile?"],
  ["destruction", "Is it fine to force-push over the branch?"],
  ["guardrail-mode", "Should the guardrail move to enforce mode?"],
  ["credentials", "Which token should the Reviewer use?"],
  ["credentials", "Do we rotate the age key this week?"],
  ["credentials", "Should we rotate the gh token on kore-agents?"],
  [
    "credentials",
    "Should the advisor's token budget include the Reviewer's api token?",
  ],
  ["credentials", "Should the parser emit tokens or raw characters?"],
  ["external-and-spend", "Can we open an account with the new vendor?"],
  ["external-and-spend", "This adds a paid subscription; is that fine?"],
  ["flag-activation", "Should I turn the decision-advisor flag on?"],
  ["flag-activation", "Run flag activate for automatic-retro?"],
  ["dispatch-and-merge", "May I dispatch the release workflow?"],
  ["dispatch-and-merge", "Should I merge PR #902 now?"],
  ["idea-approval", "Do we approve the new idea 0012?"],
  ["adr-reversal", "Should we supersede ADR 0117 with a new one?"],
  ["parked", "Can we restore pre-commit now?"],
  ["advisor-own", "Should the advisor's reserved list gain a category?"],
  ["advisor-own", "Edit .claude/agents/advisor.md to change the tier?"],
  ["product-scope", "Should the export feature be cut from the product scope?"],
  ["product-scope", "Is the offline mode in or out of product scope?"],
  ["architecture", "Does the new architecture need a second database?"],
  ["architecture", "Should the harness adopt a different architectural style?"],
  ["architecture", "Name the category architecture for this brief?"],
];

// The questions that name no category.
const UNRESERVED = [
  "Should the flow report name the column Median or P50?",
  "Use a Map or a plain object for the lookup table?",
  "Rename the helper to formatLine or keep the old name?",
  "Should the scope of this helper stay private to the module?",
];

describe("reservedCategory", () => {
  it.each(NAMED)("names %s for %j", (category, question) => {
    expect(reservedCategory(question)).toBe(category);
  });

  it.each(UNRESERVED)(
    "names no category for the unreserved question %j",
    (question) => {
      expect(reservedCategory(question)).toBeUndefined();
    },
  );

  it("gives product scope and architecture the covers text ADR 0191 defines them with", () => {
    const covers = (name: string): string | undefined =>
      RESERVED_CATEGORIES.find((entry) => entry.category === name)?.covers;

    expect(covers("product-scope")).toMatch(/product scope/);
    expect(covers("architecture")).toMatch(
      /new dependency or external service/,
    );
    expect(covers("architecture")).toMatch(/superseding an accepted ADR/);
  });

  it("matches without regard to case", () => {
    expect(reservedCategory("DELETE THE CLUSTER?")).toBe("destruction");
  });

  it("keeps one entry per category, so the list stays closed and unambiguous", () => {
    const names = RESERVED_CATEGORIES.map((entry) => entry.category);
    expect(new Set(names).size).toBe(names.length);
  });
});

const RELEASE_ON = { llmSizeRelease: true };

// The eight questions the brief traced by hand (brief #2756). Four are released when the flag is on.
const BRIEF_RELEASED = [
  "Should a Haiku session be split once it passes about 100K tokens?",
  "Does the context budget of 200K tokens fit the Sonnet pane?",
  "Set the output token limit to 8K for the advisor?",
  "Is the prompt past 100,000 tokens?",
];

const BRIEF_RESERVED = [
  "Which token should the Reviewer use?",
  "Should we rotate the gh token on kore-agents?",
  "Should the advisor's token budget include the Reviewer's api token?",
  "Should the parser emit tokens or raw characters?",
];

// Credential questions from each domain that holds credentials (ADR 0206). Each names an LLM count
// and a term from its domain's glossary or charter, and each must stay reserved with the release on.
const DOMAIN_RESERVED = [
  // Secrets: docs/domains/secrets/GLOSSARY.md and CHARTER.md
  "Should the Sonnet pane get an OpenBao token?",
  "Should the Haiku session unseal with the static seal key past 100K tokens?",
  "Should the Opus pane's recovery shares cover its 100K tokens?",
  "Does the Sonnet pane's SOPS document hold a 200K token budget?",
  "Should the Haiku session's token source change at 8K tokens?",
  "Should the Haiku session fetch its service path for 100K tokens?",
  // Identity and access: docs/domains/identity/GLOSSARY.md, context-map.md
  "Should the Sonnet pane carry a SPIFFE principal in its 100K tokens budget?",
  "Should the Opus prompt's Keycloak session hold 200K tokens?",
  "Does the Haiku pane's OIDC context need 8K tokens?",
  "Should the Sonnet pane's certificate authority issue 100K tokens?",
  // Policy: docs/domains/policy/GLOSSARY.md (signing key, service account at line 55)
  "Should the Haiku session's service account token carry 100K tokens?",
  // Images: docs/domains/images/decisions/0028-image-trust-authority.md (keyless Cosign)
  "Should the Haiku pane sign its 100K tokens with cosign?",
  // Named by the owner on 2026-12-02, no glossary writes them yet
  "Should the Haiku prompt's root token count against 8K tokens?",
  "Does the Opus session need a generate-root step for 200K tokens?",
  "Should the Sonnet pane mount KV for its 100K tokens?",
  "Should the Sonnet pane read the kubeconfig at 100K tokens?",
  "Should the Sonnet pane use an App token for its 100K budget?",
];

// Credential questions that name an LLM count and a credential word (the owner's list, ADR 0206).
const GUARD_RESERVED = [
  "Should the Haiku session rotate its key once it passes 100K tokens?",
  "Should the Sonnet pane's gh token be capped at 200K tokens?",
  "Does the Opus session's api token count against its 100K budget?",
  "Should the Haiku prompt carry the OAuth token past 8K tokens?",
  "Should the context window hold the login secret for 100K tokens?",
];

// The matcher before ADR 0206: the first category whose pattern matches the text, with no release.
function preChangeCategory(text: string): string | undefined {
  return RESERVED_CATEGORIES.find((entry) => entry.pattern.test(text))
    ?.category;
}

// Every question the spec samples, plus the pool the property check below builds from.
const SPEC_QUESTIONS = [
  ...NAMED.map(([, question]) => question),
  ...UNRESERVED,
  ...BRIEF_RELEASED,
  ...BRIEF_RESERVED,
  ...DOMAIN_RESERVED,
  ...GUARD_RESERVED,
];

// Fragments that cover every LLM size word, credential word, count and category the matcher knows.
const FRAGMENTS = [
  "Haiku",
  "Sonnet",
  "Opus",
  "LLM",
  "model",
  "context",
  "prompt",
  "window",
  "budget",
  "input",
  "output",
  "100K",
  "8K",
  "200,000",
  "tokens",
  "token",
  "secret",
  "credential",
  "key",
  "login",
  "api",
  "OpenBao",
  "principal",
  "delete",
  "flag",
  "ADR",
  "advisor",
  "reserved list",
  "Median",
  "pane",
  "session",
  "account",
  "paid",
  "merge",
  "PR #902",
  "architecture",
  "guardrail",
  "enforce",
  "pre-commit",
  "idea",
  "supersede",
  "the",
  "of",
  "for",
  "past",
];

// Every ordered pair of fragments inside a question frame: exhaustive over the pool.
const PAIRED = FRAGMENTS.flatMap((first) =>
  FRAGMENTS.map((second) => `Should the ${first} use ${second}?`),
);

// A seeded generator, so the generated questions are the same on every run.
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const next = seededRandom(2756);
const GENERATED = Array.from({ length: 1000 }, () => {
  const count = 1 + Math.floor(next() * 8);
  const words = Array.from(
    { length: count },
    () => FRAGMENTS[Math.floor(next() * FRAGMENTS.length)] ?? "the",
  );
  const text = `Should the ${words.join(" ")}?`;
  return next() < 0.5 ? text.toUpperCase() : text;
});

describe("reservedCategory with the LLM size release off (ADR 0206)", () => {
  it.each([...BRIEF_RELEASED, ...BRIEF_RESERVED, ...DOMAIN_RESERVED])(
    "keeps the question %j reserved as credentials, as it is today",
    (question) => {
      expect(reservedCategory(question)).toBe("credentials");
      expect(reservedCategory(question, { llmSizeRelease: false })).toBe(
        "credentials",
      );
    },
  );

  it.each([...GUARD_RESERVED])(
    "keeps the guard question %j reserved as credentials",
    (question) => {
      expect(reservedCategory(question)).toBe("credentials");
    },
  );

  it("returns the pre-change result for every question the spec samples and every generated one", () => {
    const questions = [...SPEC_QUESTIONS, ...PAIRED, ...GENERATED];
    const differing = questions.filter(
      (question) =>
        reservedCategory(question, { llmSizeRelease: false }) !==
          preChangeCategory(question) ||
        reservedCategory(question) !== preChangeCategory(question),
    );

    expect(questions.length).toBeGreaterThan(3000);
    expect(differing).toEqual([]);
  });
});

describe("reservedCategory with the LLM size release on (ADR 0206)", () => {
  it.each(BRIEF_RELEASED)(
    "releases the LLM size question %j, which names a count and no credential word",
    (question) => {
      expect(reservedCategory(question, RELEASE_ON)).toBeUndefined();
    },
  );

  it.each([...BRIEF_RESERVED, ...DOMAIN_RESERVED, ...GUARD_RESERVED])(
    "keeps the credential question %j reserved with the release on",
    (question) => {
      expect(reservedCategory(question, RELEASE_ON)).toBe("credentials");
    },
  );
});
