import { describe, expect, it } from "vitest";
import { renderSection, spliceSection } from "./section.js";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const SKIPS =
  "### Diagram\n\nSkipped: harness pr evidence does not draw the diagram yet (ADR 0195).\n\n### Proof\n\nSkipped: harness pr evidence does not write the proof yet (ADR 0195).\n";

describe("renderSection writes the Evidence section of a pull request", () => {
  it("names the head, shows each run and states the diagram and proof skips", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [{ command: "npm test", code: 0, output: "ok\n" }],
      }),
    ).toBe(
      `## Evidence\n\nHead: \`${HEAD}\`\n\n### Run\n\n\`npm test\` exits 0\n\n\`\`\`text\nok\n\`\`\`\n\n${SKIPS}`,
    );
  });

  it("separates runs and records a failed exit code", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [
          { command: "npm test", code: 0, output: "ok\n" },
          { command: "npm run lint", code: 1, output: "" },
        ],
      }),
    ).toBe(
      `## Evidence\n\nHead: \`${HEAD}\`\n\n### Run\n\n\`npm test\` exits 0\n\n\`\`\`text\nok\n\`\`\`\n\n\`npm run lint\` exits 1\n\n(no output)\n\n${SKIPS}`,
    );
  });
});

const SECTION = renderSection({
  head: HEAD,
  runs: [{ command: "npm test", code: 0, output: "ok\n" }],
});

describe("spliceSection places the section before the declaration", () => {
  it("keeps the Safety pattern line last, after the section", () => {
    const body = "Summary.\n\nRefs #5\nSafety pattern: no-behaviour-change\n";
    expect(spliceSection(body, SECTION)).toEqual({
      body: `Summary.\n\n${SECTION}\nRefs #5\nSafety pattern: no-behaviour-change\n`,
    });
  });

  it("replaces an earlier Evidence section, so rerunning never duplicates it", () => {
    const body =
      "Summary.\n\n## Evidence\n\nHead: `old`\n\nRefs #5\nSafety pattern: no-behaviour-change\n";
    const once = spliceSection(body, SECTION);
    expect(once).toEqual({
      body: `Summary.\n\n${SECTION}\nRefs #5\nSafety pattern: no-behaviour-change\n`,
    });
    if (!("body" in once)) {
      throw new Error("expected a body");
    }
    expect(spliceSection(once.body, SECTION)).toEqual(once);
  });

  it("refuses a body with no Safety pattern line rather than guessing where to place it", () => {
    expect(spliceSection("Summary only.\n", SECTION)).toEqual({
      error: expect.stringContaining("no Safety pattern line"),
    });
  });
});
