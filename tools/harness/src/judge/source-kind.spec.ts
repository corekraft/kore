import { describe, expect, it } from "vitest";
import { parseDiff, type ChangedFile } from "./diff.js";
import { allQuiet, nonTestSources, testSupport } from "./source-kind.js";

const changed = (path: string, previousPath = path) =>
  ({ path, previousPath }) as ChangedFile;

const parsed = (header: string[]) =>
  parseDiff(`${header.join("\n")}\n`)[0] as ChangedFile;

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

  it("drops a Kotlin test under src/test and keeps the Kotlin source beside it", () => {
    const sources = nonTestSources([
      changed("apps/web/src/test/kotlin/WebTest.kt"),
      changed("apps/web/src/main/kotlin/Web.kt"),
    ]);

    expect(sources.map((file) => file.path)).toEqual([
      "apps/web/src/main/kotlin/Web.kt",
    ]);
  });
});

describe("a Kotlin test under an app's src/test is no behaviour", () => {
  it.each([
    "apps/web/src/test/kotlin/WebTest.kt",
    "apps/web/feature/src/test/kotlin/a/b/FeatureTest.kt",
  ])("treats %s as quiet", (path) => {
    expect(allQuiet(changed(path))).toBe(true);
  });

  it("does not treat a Kotlin test as quiet when the match does not start at the start of the path", () => {
    expect(allQuiet(changed("lib/apps/web/src/test/kotlin/WebTest.kt"))).toBe(
      false,
    );
  });

  it.each([
    "apps/web/src/main/kotlin/src/test/WebTest.kt",
    "apps/web/src/main/src/test/WebTest.kt",
  ])(
    "does not treat %s as quiet, because src/main comes before src/test",
    (path) => {
      expect(allQuiet(changed(path))).toBe(false);
    },
  );

  it("treats a path where src/test comes before src/main as quiet, because only src/main before src/test counts", () => {
    expect(
      allQuiet(changed("apps/web/src/test/kotlin/src/main/WebTest.kt")),
    ).toBe(true);
  });

  it.each([
    "apps/web/src/test/resources/fixture.kt",
    "apps/web/src/test/kotlin/WebTest.kts",
    "apps/web/build.gradle.kts",
  ])("keeps %s as behaviour, as it was before", (path) => {
    expect(allQuiet(changed(path))).toBe(false);
  });
});

describe("an added, deleted or renamed Kotlin test is judged by each of its paths", () => {
  it("treats an added Kotlin test as quiet", () => {
    const file = parsed([
      "diff --git a/apps/web/src/test/kotlin/WebTest.kt b/apps/web/src/test/kotlin/WebTest.kt",
      "new file mode 100644",
      "index 0000000..e69de29",
    ]);

    expect(allQuiet(file)).toBe(true);
  });

  it("treats a deleted Kotlin test as quiet", () => {
    const file = parsed([
      "diff --git a/apps/web/src/test/kotlin/WebTest.kt b/apps/web/src/test/kotlin/WebTest.kt",
      "deleted file mode 100644",
      "index e69de29..0000000",
    ]);

    expect(allQuiet(file)).toBe(true);
  });

  it("treats a rename within src/test as quiet, because both paths are Kotlin tests", () => {
    const file = parsed([
      "diff --git a/apps/web/src/test/kotlin/Old.kt b/apps/web/src/test/kotlin/New.kt",
      "similarity index 100%",
      "rename from apps/web/src/test/kotlin/Old.kt",
      "rename to apps/web/src/test/kotlin/New.kt",
    ]);

    expect(allQuiet(file)).toBe(true);
  });

  it("keeps a rename from src/main into src/test as behaviour, because its old path counts", () => {
    const file = parsed([
      "diff --git a/apps/web/src/main/kotlin/Web.kt b/apps/web/src/test/kotlin/Web.kt",
      "similarity index 100%",
      "rename from apps/web/src/main/kotlin/Web.kt",
      "rename to apps/web/src/test/kotlin/Web.kt",
    ]);

    expect(allQuiet(file)).toBe(false);
  });

  it("keeps a rename from src/test into src/main as behaviour, because its new path counts", () => {
    const file = parsed([
      "diff --git a/apps/web/src/test/kotlin/Web.kt b/apps/web/src/main/kotlin/Web.kt",
      "similarity index 100%",
      "rename from apps/web/src/test/kotlin/Web.kt",
      "rename to apps/web/src/main/kotlin/Web.kt",
    ]);

    expect(allQuiet(file)).toBe(false);
  });
});
