// The factory roles' corpus is data (idea 0090): the spec keeps it from losing a role or the advisor's
// kept commands silently. The cases run through the hook in integration/hook/guard-corpus.spec.ts.

import { describe, expect, it } from "vitest";
import { FACTORY_ORDINARY } from "./guard-corpus-factory.js";

const SPAWN = "session spawn --role reader --name retry-reader";
const inputsOf = (
  role: string,
  cases: readonly { role?: string; input: string }[],
) => cases.filter((c) => c.role === role).map((c) => c.input);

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

  it("keeps the advisor decision tool always allowed", () => {
    expect(
      inputsOf("advisor", FACTORY_ORDINARY).some((input) =>
        input.includes("decision make"),
      ),
    ).toBe(true);
  });
});
