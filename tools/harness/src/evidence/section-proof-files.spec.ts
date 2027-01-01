import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlineCode, renderOutput } from "./output.js";
import { MAX_LISTED_TEST_FILES, renderSection } from "./section.js";

vi.mock("./no-test.js", () => ({ noTestLine: vi.fn(), noTestOf: vi.fn() }));
vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

vi.mock("./output.js", () => ({
  inlineCode: vi.fn(),
  mermaid: vi.fn(),
  renderOutput: vi.fn(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE = "fedcba9876543210fedcba9876543210fedcba98";
const RUN = { command: "npm test", code: 0, output: "ok\n" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(inlineCode).mockImplementation((text) => `<code ${text}>`);
  vi.mocked(renderOutput).mockImplementation((output) => `<output ${output}>`);
});

describe("renderSection caps the test files its Proof part lists", () => {
  it("lists only the first applied test files and counts the rest, so a change with 2,000 spec files stays under GitHub's body limit", () => {
    const applied = Array.from(
      { length: 2000 },
      (_, i) =>
        `tools/harness/src/area-${i}/some-long-feature-name-${i}.spec.ts`,
    );
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      proof: { base: BASE, applied, runs: [] },
    });
    const listed = applied.slice(0, MAX_LISTED_TEST_FILES);

    expect(section.length).toBeLessThan(65_536);
    expect(section).toContain(
      `Test files applied at the merge base <code ${BASE}>: ${listed.map((file) => `<code ${file}>`).join(", ")}, and ${2000 - MAX_LISTED_TEST_FILES} more.\n`,
    );
    expect(section).not.toContain(`<code ${applied[MAX_LISTED_TEST_FILES]}>`);
  });

  it("lists every applied test file when there are exactly as many as the cap", () => {
    const applied = Array.from(
      { length: MAX_LISTED_TEST_FILES },
      (_, i) => `a${i}.spec.ts`,
    );
    const section = renderSection({
      head: HEAD,
      runs: [RUN],
      proof: { base: BASE, applied, runs: [] },
    });

    expect(section).toContain(
      `: ${applied.map((file) => `<code ${file}>`).join(", ")}.\n`,
    );
    expect(section).not.toContain("more.");
  });
});
