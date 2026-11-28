// The factory roles' corpus is data (idea 0090): the spec keeps it from losing a role, a kind of
// attempt or the advisor's kept commands silently. The cases run through the hook in
// integration/hook/guard-corpus.spec.ts.

import { describe, expect, it } from "vitest";
import {
  FACTORY_FLAGGED_REFUSED,
  FACTORY_ORDINARY,
  FACTORY_REFUSED,
} from "./guard-corpus-factory.js";

const READ_ONLY = [
  "answerer",
  "orchestrator",
  "griller",
  "ticket-review",
  "evidence-freshness",
  "release-gate",
  "goal-check",
];
const SPAWN = "session spawn --role reader --name retry-reader";
const inputsOf = (
  role: string,
  cases: readonly { role?: string; input: string }[],
) => cases.filter((c) => c.role === role).map((c) => c.input);

describe("factory role corpus data", () => {
  it("names the read-only rule on every refusal", () => {
    expect(
      [...FACTORY_REFUSED, ...FACTORY_FLAGGED_REFUSED].filter(
        (c) => c.rule !== "role-read-only",
      ),
    ).toEqual([]);
  });

  it.each(READ_ONLY)(
    "refuses %s a file write, a shell write, a GitHub write, a writer spawn and a widened reader spawn",
    (role) => {
      const refused = inputsOf(role, FACTORY_REFUSED);
      for (const attempt of [
        "notes.md",
        "echo x > notes.md",
        "gh issue create",
        "decision make",
        "--role writer",
        "--worktree",
        "--model",
        "flag activate",
      ]) {
        expect(
          refused.some((input) => input.includes(attempt)),
          attempt,
        ).toBe(true);
      }
    },
  );

  it("refuses a plain reader spawn only to the roles that consult no reader", () => {
    const plain = FACTORY_REFUSED.filter(
      (c) =>
        c.input.includes(SPAWN) &&
        !/--(worktree|model|role writer)/.test(c.input),
    ).map((c) => c.role);
    expect(new Set(plain)).toEqual(
      new Set([
        "goal-check",
        "griller",
        "orchestrator",
        "release-gate",
        "ticket-review",
      ]),
    );
  });
});

describe("factory role corpus data: what the consulting roles keep", () => {
  it("lets the consulting roles and the advisor spawn a reader and wait on it", () => {
    for (const role of ["answerer", "evidence-freshness", "advisor"]) {
      const allowed = inputsOf(role, FACTORY_ORDINARY);
      expect(
        allowed.some((input) => input.includes(SPAWN)),
        role,
      ).toBe(true);
      expect(
        allowed.some((input) => input.includes("session wait")),
        role,
      ).toBe(true);
    }
  });

  it("keeps the advisor's decision tool: never refused, always allowed", () => {
    expect(
      FACTORY_FLAGGED_REFUSED.filter((c) => c.input.includes("decision make")),
    ).toEqual([]);
    expect(
      inputsOf("advisor", FACTORY_ORDINARY).some((input) =>
        input.includes("decision make"),
      ),
    ).toBe(true);
  });

  it("puts only the advisor in the flagged refusals", () => {
    expect(new Set(FACTORY_FLAGGED_REFUSED.map((c) => c.role))).toEqual(
      new Set(["advisor"]),
    );
    expect(FACTORY_FLAGGED_REFUSED.length).toBeGreaterThan(5);
  });
});
