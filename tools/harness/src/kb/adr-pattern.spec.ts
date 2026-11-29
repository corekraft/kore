// The tracked-file pattern for an ADR: a Markdown file directly in docs/decisions or in a domain's decisions folder (ADR 0193).
// ADR: 0193

import { describe, expect, it } from "vitest";
import { ADR } from "./adr-pattern.js";

describe("the ADR file pattern", () => {
  it.each([
    "docs/decisions/0001-first.md",
    "docs/domains/identity/decisions/0150-sessions.md",
  ])("matches the ADR file %s in either decisions folder", (path) => {
    expect(ADR.test(path)).toBe(true);
  });

  it.each([
    "docs/domains/identity/CHARTER.md",
    "docs/decisions/0001-first.txt",
    "docs/domains/identity/decisions/nested/0150-sessions.md",
    "infra/plans/1-initialize.md",
    "docs/decisions/moved.md",
    "docs/domains/identity/decisions/README.md",
  ])(
    "does not match %s, which is not a numbered ADR file in a decisions folder",
    (path) => {
      expect(ADR.test(path)).toBe(false);
    },
  );
});
