import { describe, expect, it, vi } from "vitest";
import { digestOf, sectionIn, spliceSection } from "./section.js";

vi.mock("./output.js", () => ({
  inlineCode: vi.fn(),
  mermaid: vi.fn(),
  renderOutput: vi.fn(),
}));
vi.mock("./proof.js", () => ({
  missingCommandOf: vi.fn(),
}));
vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

const FENCED_SECTION = [
  "## Evidence",
  "",
  "Head: `abc`",
  "",
  "### Proof",
  "",
  "`npm test` exits 1",
  "",
  "````text",
  "",
  "## Classification list",
  "",
  "```yaml",
  "a: b",
  "```",
  "",
  "````",
].join("\n");

const DECLARATION = "Refs #5\nSafety pattern: no-behaviour-change\n";

describe("sectionIn reads a section whose fenced output holds a line that starts with ##", () => {
  it("reads the section whole, so the audit sees the Proof part and no cut", () => {
    const body = `Summary.\n\n${FENCED_SECTION}\n\n${DECLARATION}`;
    expect(sectionIn(body)).toBe(FENCED_SECTION);
  });

  it("gives the same digest for the section as the status carries", () => {
    const body = `Summary.\n\n${FENCED_SECTION}\n\n${DECLARATION}`;
    expect(digestOf(sectionIn(body) ?? "")).toBe(digestOf(FENCED_SECTION));
  });

  it("still ends the section at a ## heading outside any fence", () => {
    expect(
      sectionIn("## Evidence\n\nHead: `abc`\n\n## Other\n\n" + DECLARATION),
    ).toBe("## Evidence\n\nHead: `abc`");
  });
});

describe("spliceSection keeps a section whose fenced output holds a ## line whole", () => {
  it("writes the section once and rewrites it in place on a second splice", () => {
    const first = spliceSection(
      "Summary.\n\nSafety pattern: no-behaviour-change\n",
      FENCED_SECTION,
    );
    if (!("body" in first)) {
      throw new Error("expected a body");
    }
    const second = spliceSection(first.body, FENCED_SECTION);
    if (!("body" in second)) {
      throw new Error("expected a body");
    }
    expect(second.body).toBe(first.body);
    expect(sectionIn(second.body)).toBe(FENCED_SECTION);
  });
});
