import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { allQuiet, nonTestSources, testSupport } from "./source-kind.js";

const changed = (path: string, previousPath = path) =>
  ({ path, previousPath }) as ChangedFile;

describe("allQuiet is true only for a file that cannot change behaviour", () => {
  it.each([
    "README.md",
    "docs/domains/factory/decisions/0142-example.md",
    "tools/harness/src/judge/allow.spec.ts",
    "tools/harness/src/judge/allow.test.mjs",
    "docs/notes.txt",
  ])("treats %s as quiet", (path) => {
    expect(allQuiet(changed(path))).toBe(true);
  });

  it.each(["tools/harness/src/judge/source-kind.ts", "mydocs/a.ts"])(
    "does not treat %s as quiet, because it can change behaviour",
    (path) => {
      expect(allQuiet(changed(path))).toBe(false);
    },
  );

  it("does not treat a rename out of source into docs as quiet", () => {
    expect(allQuiet(changed("docs/a.md", "tools/harness/src/a.ts"))).toBe(
      false,
    );
  });
});

describe("testSupport is true only for test helpers, fixtures and live harnesses", () => {
  it.each([
    "tools/harness/src/judge/hints.fixtures.ts",
    "tools/harness/src/judge/tooling-fixtures.mts",
    "tools/harness/src/judge/command-support.js",
    "tools/harness/src/judge/pr.live.ts",
    "tools/harness/testing/helper.ts",
  ])("treats %s as test support", (path) => {
    expect(testSupport(changed(path))).toBe(true);
  });

  it.each(["tools/harness/src/judge/source-kind.ts", "src/testing-tools.ts"])(
    "does not treat %s as test support",
    (path) => {
      expect(testSupport(changed(path))).toBe(false);
    },
  );

  it("does not treat a rename out of source into a fixture as test support", () => {
    expect(
      testSupport(changed("tools/harness/a.fixtures.ts", "tools/harness/a.ts")),
    ).toBe(false);
  });
});

describe("nonTestSources keeps only the files that can change behaviour", () => {
  it("drops quiet files and test support, and keeps source in its order", () => {
    const sources = nonTestSources([
      changed("tools/harness/src/judge/first.ts"),
      changed("README.md"),
      changed("tools/harness/src/judge/first.spec.ts"),
      changed("tools/harness/src/judge/hints.fixtures.ts"),
      changed("tools/harness/testing/helper.ts"),
      changed("tools/harness/src/judge/second.ts"),
    ]);

    expect(sources.map((file) => file.path)).toEqual([
      "tools/harness/src/judge/first.ts",
      "tools/harness/src/judge/second.ts",
    ]);
  });

  it("returns an empty list when every file is quiet or test support", () => {
    expect(
      nonTestSources([changed("docs/a.md"), changed("b.fixtures.ts")]),
    ).toEqual([]);
  });
});
