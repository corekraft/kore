import { describe, expect, it, vi } from "vitest";
import { renderSection } from "./section.js";

vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE = "1111222233334444555566667777888899990000";
const GITHUB_BODY_LIMIT = 65_536;
const LONG_LINE_LENGTH = 100_000;
const KEPT_WIDTH = 500;
const CUT_LENGTH = LONG_LINE_LENGTH - KEPT_WIDTH;
const LONG_LINE = "x".repeat(LONG_LINE_LENGTH);

const section = renderSection({
  head: HEAD,
  runs: [],
  proof: {
    base: BASE,
    applied: [],
    runs: [
      {
        command: "mise run test-related tools/harness/src/a.spec.ts",
        code: 1,
        output: `${LONG_LINE}\nAssertionError: expected true\n`,
        verdict: "proves",
      },
    ],
  },
});

describe("renderSection keeps one very long line of a Proof output inside the body limit", () => {
  it("keeps the section under GitHub's body limit, so the body with it can post", () => {
    expect(section.length).toBeLessThan(GITHUB_BODY_LIMIT);
  });

  it("cuts the long line to its width and ends it with the number of characters cut", () => {
    expect(section).toContain(
      `${"x".repeat(KEPT_WIDTH)} [cut ${CUT_LENGTH} characters]`,
    );
    expect(section).not.toContain("x".repeat(KEPT_WIDTH + 1));
  });

  it("keeps the short lines of the same output whole", () => {
    expect(section).toContain("AssertionError: expected true");
  });
});
