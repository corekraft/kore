import { describe, expect, it } from "vitest";
import { splitSummary } from "./section.js";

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

  it("refuses a body with no Safety pattern line, since it cannot tell the summary from the declaration", () => {
    expect(splitSummary("Summary only.\n")).toEqual({
      error: expect.stringContaining("no Safety pattern line"),
    });
  });
});
