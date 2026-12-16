import { expect, test } from "vitest";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
  strongestPattern,
} from "./safety-pattern.js";

test("the safety pattern is read from the Safety-pattern trailer of the head commit", () => {
  expect(
    safetyTrailer(
      "feat: add the eval runner\n\nSafety-pattern: feature-flagged\n",
    ),
  ).toBe("feature-flagged");
});

test("a head commit with no Safety-pattern trailer reads as no pattern", () => {
  expect(safetyTrailer("feat: add the eval runner\n")).toBeUndefined();
});

test("the trailer key is matched without regard to case", () => {
  expect(safetyTrailer("fix: a\n\nsafety-pattern: no-behaviour-change\n")).toBe(
    "no-behaviour-change",
  );
});

test("a commit with no trailer is refused, naming the five patterns to choose from", () => {
  expect(
    patternFailures({
      pattern: undefined,
      changedPaths: ["src/app.ts"],
      newFlags: [],
    }),
  ).toEqual([
    "the head commit has no Safety-pattern trailer; add one of no-behaviour-change, feature-flagged, dark-launched, expand-contract, branch-by-abstraction",
  ]);
});

test("branch-by-abstraction is accepted as a safety pattern for a change with no migration or new flag", () => {
  expect(
    patternFailures({
      pattern: "branch-by-abstraction",
      changedPaths: ["src/app.ts"],
      newFlags: [],
    }),
  ).toEqual([]);
});

test("a migration declared branch-by-abstraction is refused, since it needs expand-contract", () => {
  expect(
    patternFailures({
      pattern: "branch-by-abstraction",
      changedPaths: ["migrations/0002_add_column.sql", "src/app.ts"],
      newFlags: [],
    }),
  ).toEqual([
    "a migration under migrations/ needs the safety pattern expand-contract, not branch-by-abstraction",
  ]);
});

test("a pattern outside the five is refused, naming the five", () => {
  expect(
    patternFailures({
      pattern: "big-bang",
      changedPaths: ["src/app.ts"],
      newFlags: [],
    }),
  ).toEqual([
    'Safety-pattern must be one of no-behaviour-change, feature-flagged, dark-launched, expand-contract, branch-by-abstraction; got "big-bang"',
  ]);
});

test("a migration forces expand-contract, so a feature-flagged claim on it is refused", () => {
  expect(
    patternFailures({
      pattern: "feature-flagged",
      changedPaths: ["migrations/0002_add_column.sql", "src/app.ts"],
      newFlags: [],
    }),
  ).toEqual([
    "a migration under migrations/ needs the safety pattern expand-contract, not feature-flagged",
  ]);
});

test("a migration declared expand-contract is accepted", () => {
  expect(
    patternFailures({
      pattern: "expand-contract",
      changedPaths: ["migrations/0002_add_column.sql"],
      newFlags: [],
    }),
  ).toEqual([]);
});

test("a new flag forces feature-flagged, so a dark-launched claim on it is refused", () => {
  expect(
    patternFailures({
      pattern: "dark-launched",
      changedPaths: ["src/app.ts", "flags.yaml"],
      newFlags: ["leads.new-checkout"],
    }),
  ).toEqual([
    "a new flag (leads.new-checkout) needs the safety pattern feature-flagged, not dark-launched",
  ]);
});

test("a new flag declared feature-flagged is accepted", () => {
  expect(
    patternFailures({
      pattern: "feature-flagged",
      changedPaths: ["src/app.ts", "flags.yaml"],
      newFlags: ["leads.new-checkout"],
    }),
  ).toEqual([]);
});

test("no-behaviour-change is refused for any changed file that is neither a test nor a doc", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/app.ts", "docs/readme.md"],
      newFlags: [],
    }),
  ).toEqual([
    "no-behaviour-change allows only tests and docs; these changed files are not: src/app.ts",
  ]);
});

test("no-behaviour-change is accepted when every changed file is a test or a doc", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: [
        "tests/app.test.ts",
        "src/app.spec.ts",
        "README.md",
        "docs/decisions/0001-x.md",
        "tests/__tests__/helper.ts",
      ],
      newFlags: [],
    }),
  ).toEqual([]);
});

test("a feature-flagged claim is not forced where no new flag or migration changed", () => {
  expect(
    patternFailures({
      pattern: "feature-flagged",
      changedPaths: ["src/app.ts"],
      newFlags: [],
    }),
  ).toEqual([]);
});

test("the identity test is read from the Identity-test trailer of the head commit", () => {
  expect(
    identityTrailer(
      "refactor: name the scheme\n\nSafety-pattern: no-behaviour-change\nIdentity-test: src/scheme.spec.ts\n",
    ),
  ).toBe("src/scheme.spec.ts");
});

test("a head commit with no Identity-test trailer reads as no identity test", () => {
  expect(
    identityTrailer("refactor: a\n\nSafety-pattern: no-behaviour-change\n"),
  ).toBeUndefined();
});

test("with the identity source off, a source change under no-behaviour-change fails as it does today, even with a valid trailer", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/scheme.ts", "src/scheme.spec.ts"],
      newFlags: [],
    }),
  ).toEqual([
    "no-behaviour-change allows only tests and docs; these changed files are not: src/scheme.ts",
  ]);
});

test("with the identity source on, a source file passes when the head commit names a test file that the same change touched", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/scheme.ts", "src/scheme.spec.ts"],
      newFlags: [],
      identity: { test: "src/scheme.spec.ts" },
    }),
  ).toEqual([]);
});

test("with the identity source on, a source file with no Identity-test trailer fails and the failure names the trailer", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/scheme.ts", "src/scheme.spec.ts"],
      newFlags: [],
      identity: { test: undefined },
    }),
  ).toEqual([
    "no-behaviour-change changed src/scheme.ts, which is not a test or a doc, and the head commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>",
  ]);
});

test("with the identity source on, a trailer for a file that the change did not touch fails and the failure names the trailer", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/scheme.ts"],
      newFlags: [],
      identity: { test: "src/scheme.spec.ts" },
    }),
  ).toEqual([
    "no-behaviour-change changed src/scheme.ts, which is not a test or a doc, and the Identity-test trailer names src/scheme.spec.ts, which this change does not add or change; name a test file in the change",
  ]);
});

test("with the identity source on, a trailer for a file that is not a test fails and the failure names the trailer", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/scheme.ts", "src/other.ts"],
      newFlags: [],
      identity: { test: "src/other.ts" },
    }),
  ).toEqual([
    "no-behaviour-change changed src/scheme.ts, src/other.ts, which are not a test or a doc, and the Identity-test trailer names src/other.ts, which is not a test file; name a spec or test file",
  ]);
});

test("with the identity source on, a change under .github/ alone passes with no trailer", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: [".github/workflows/ci.yml"],
      newFlags: [],
      identity: { test: undefined },
    }),
  ).toEqual([]);
});

test("with the identity source on, a change of only tests, docs and .github/ paths passes with no trailer", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: [
        ".github/workflows/images.yml",
        "tests/images-workflow.test.mjs",
        "README.md",
      ],
      newFlags: [],
      identity: { test: undefined },
    }),
  ).toEqual([]);
});

test("a commit with no trailer is named by the owner the caller gives, not as the head commit", () => {
  expect(
    patternFailures({
      pattern: undefined,
      changedPaths: ["src/app.ts"],
      newFlags: [],
      owner: "this commit",
    }),
  ).toEqual([
    "this commit has no Safety-pattern trailer; add one of no-behaviour-change, feature-flagged, dark-launched, expand-contract, branch-by-abstraction",
  ]);
});

test("a missing Identity-test trailer names the owner the caller gives", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/scheme.ts", "src/scheme.spec.ts"],
      newFlags: [],
      identity: { test: undefined },
      owner: "this commit",
    }),
  ).toEqual([
    "no-behaviour-change changed src/scheme.ts, which is not a test or a doc, and this commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>",
  ]);
});

test("the strongest pattern of a list puts expand-contract first, then branch-by-abstraction, dark-launched, feature-flagged and no-behaviour-change", () => {
  expect(strongestPattern(["no-behaviour-change", "feature-flagged"])).toBe(
    "feature-flagged",
  );
  expect(strongestPattern(["feature-flagged", "dark-launched"])).toBe(
    "dark-launched",
  );
  expect(strongestPattern(["dark-launched", "branch-by-abstraction"])).toBe(
    "branch-by-abstraction",
  );
  expect(
    strongestPattern([
      "expand-contract",
      "branch-by-abstraction",
      "no-behaviour-change",
    ]),
  ).toBe("expand-contract");
});

test("the strongest pattern of no patterns is none", () => {
  expect(strongestPattern([])).toBeUndefined();
});

test("a commit that adds a migration and a new flag is accepted as expand-contract, since the manifest ships the flag off", () => {
  expect(
    patternFailures({
      pattern: "expand-contract",
      changedPaths: ["migrations/V5__heartbeat.sql", "flags.yaml"],
      newFlags: ["leads.records"],
    }),
  ).toEqual([]);
});

test("a commit that adds a migration and a new flag is refused as feature-flagged, for the migration", () => {
  expect(
    patternFailures({
      pattern: "feature-flagged",
      changedPaths: ["migrations/V5__heartbeat.sql", "flags.yaml"],
      newFlags: ["leads.records"],
    }),
  ).toEqual([
    "a migration under migrations/ needs the safety pattern expand-contract, not feature-flagged",
  ]);
});

test("a new flag with no migration in the commit is still refused as expand-contract, and needs feature-flagged", () => {
  expect(
    patternFailures({
      pattern: "expand-contract",
      changedPaths: ["flags.yaml", "src/app.ts"],
      newFlags: ["leads.records"],
    }),
  ).toEqual([
    "a new flag (leads.records) needs the safety pattern feature-flagged, not expand-contract",
  ]);
});
