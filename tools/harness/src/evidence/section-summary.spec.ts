import { describe, expect, it, vi } from "vitest";
import { isDeclarationLine, splitSummary } from "./section.js";

vi.mock("./output.js", () => ({
  inlineCode: vi.fn(),
  mermaid: vi.fn(),
  renderOutput: vi.fn(),
}));
vi.mock("./proof.js", () => ({ missingCommandOf: vi.fn() }));
vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

const SECTION = "## Evidence\n\nHead: `abc`\n\n### Run\n\nnone\n";

describe("splitSummary separates the summary a writer may rewrite from the parts that stay", () => {
  it("keeps the Evidence section and the declaration as the rest, byte for byte", () => {
    const body = `Summary.\n\n${SECTION}\nRefs #5\nSafety pattern: no-behaviour-change\n`;
    expect(splitSummary(body)).toEqual({
      summary: "Summary.\n",
      rest: `${SECTION}\nRefs #5\nSafety pattern: no-behaviour-change\n`,
    });
  });

  it("takes the summary down to the declaration when the body has no Evidence section", () => {
    const body = "Summary.\n\nRefs #5\nSafety pattern: no-behaviour-change\n";
    expect(splitSummary(body)).toEqual({
      summary: "Summary.\n",
      rest: "Refs #5\nSafety pattern: no-behaviour-change\n",
    });
  });

  it("keeps a Refs and a Decision line that a blank line separates from the Safety line in the rest", () => {
    const body =
      "Summary.\n\nRefs #5\nDecision: https://example.com/d\n\nSafety pattern: activation\n";
    expect(splitSummary(body)).toEqual({
      summary: "Summary.\n",
      rest: "Refs #5\nDecision: https://example.com/d\n\nSafety pattern: activation\n",
    });
  });

  it("keeps a Reason and a Pattern override line above the Safety line in the rest", () => {
    const body =
      "Summary.\n\nReason: no pattern fits.\nPattern override: the ticket names none.\nSafety pattern: none\n";
    expect(splitSummary(body)).toEqual({
      summary: "Summary.\n",
      rest: "Reason: no pattern fits.\nPattern override: the ticket names none.\nSafety pattern: none\n",
    });
  });

  it("keeps a No flag and a Live run line above the Safety line in the rest", () => {
    const body =
      "Summary.\n\nRefs #5\nNo flag: the flag stays off.\nLive run: https://github.com/corekraft/kore/pull/5#issuecomment-1\nSafety pattern: expand-contract\n";
    expect(splitSummary(body)).toEqual({
      summary: "Summary.\n",
      rest: "Refs #5\nNo flag: the flag stays off.\nLive run: https://github.com/corekraft/kore/pull/5#issuecomment-1\nSafety pattern: expand-contract\n",
    });
  });

  it("keeps the declaration lines left above an Evidence section that pr evidence placed after them", () => {
    const body =
      "Summary.\n\nRefs #5\nReason: no pattern fits.\n\n## Evidence\n\nHead: `abc`\n\n### Run\n\nnone\n\nSafety pattern: none\n";
    expect(splitSummary(body)).toEqual({
      summary: "Summary.\n",
      rest: "Refs #5\nReason: no pattern fits.\n\n## Evidence\n\nHead: `abc`\n\n### Run\n\nnone\n\nSafety pattern: none\n",
    });
  });

  it("refuses a body with no Safety pattern line, naming the line to add and the rerun", () => {
    expect(splitSummary("Summary only.\n")).toEqual({
      error: expect.stringContaining(
        "Add one `Safety pattern: <pattern>` line",
      ),
    });
  });
});

describe("isDeclarationLine", () => {
  it("reads each declaration line and the Evidence heading as reserved for the pull request body", () => {
    expect(isDeclarationLine("Safety pattern: no-behaviour-change")).toBe(true);
    expect(isDeclarationLine("  Idea: 0042")).toBe(true);
    expect(isDeclarationLine("Decision: https://example.com/decision")).toBe(
      true,
    );
    expect(isDeclarationLine("Refs #2877")).toBe(true);
    expect(isDeclarationLine("## Evidence")).toBe(true);
  });

  it("leaves a line of prose that only mentions a declaration out of the reserved lines", () => {
    expect(isDeclarationLine("This summary names Idea: in prose.")).toBe(false);
    expect(isDeclarationLine("## Summary")).toBe(false);
  });
});
