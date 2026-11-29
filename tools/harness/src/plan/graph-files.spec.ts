import { describe, expect, it } from "vitest";
import { issue, nodeOf } from "./graph-support.js";

describe("buildWorkGraph ## Files parsing: bullets and code spans", () => {
  it("reads each bullet's code span as a path", () => {
    const node = nodeOf(
      [
        issue({
          number: 1,
          body: [
            "## Files",
            "",
            "- `tools/harness/src/plan/graph.ts` (new)",
            "- `tools/harness/src/plan/index.ts`",
          ].join("\n"),
        }),
      ],
      1,
    );
    expect(node.files).toEqual([
      "tools/harness/src/plan/graph.ts",
      "tools/harness/src/plan/index.ts",
    ]);
  });

  it("reads a bullet with no code span as the path word in it", () => {
    const node = nodeOf(
      [
        issue({
          number: 1,
          body: "## Files\n\n- tools/harness/src/plan/graph.ts (new)\n* docs/agents/issue-tracker.md.\n",
        }),
      ],
      1,
    );
    expect(node.files).toEqual([
      "tools/harness/src/plan/graph.ts",
      "docs/agents/issue-tracker.md",
    ]);
  });

  it("lists a path once even when two bullets name it", () => {
    const node = nodeOf(
      [
        issue({
          number: 1,
          body: "## Files\n\n- `a/one.ts`\n- `a/one.ts`\n",
        }),
      ],
      1,
    );
    expect(node.files).toEqual(["a/one.ts"]);
  });
});

describe("buildWorkGraph ## Files parsing: section bounds", () => {
  it("returns no files when the ticket has no ## Files section", () => {
    const node = nodeOf(
      [issue({ number: 1, body: "## What to build\n\n- `not/a/file.ts`\n" })],
      1,
    );
    expect(node.files).toEqual([]);
  });

  it("stops at the next level-two heading, so later bullets are not files", () => {
    const node = nodeOf(
      [
        issue({
          number: 1,
          body: [
            "## Files",
            "- `a/one.ts`",
            "",
            "## Edges",
            "- `not/this/one.ts`",
          ].join("\n"),
        }),
      ],
      1,
    );
    expect(node.files).toEqual(["a/one.ts"]);
  });

  it("keeps a ### subheading inside the section and ignores lines that are not bullets", () => {
    const node = nodeOf(
      [
        issue({
          number: 1,
          body: [
            "## Files",
            "Some prose that names `not/a/bullet.ts`.",
            "### Generated",
            "- `a/two.ts`",
          ].join("\n"),
        }),
      ],
      1,
    );
    expect(node.files).toEqual(["a/two.ts"]);
  });
});
