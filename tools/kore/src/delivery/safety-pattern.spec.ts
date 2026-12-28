import { expect, test } from "vitest";
import {
  identityTrailer,
  patternFailures,
  safetyTrailer,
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

test("no-behaviour-change is accepted for a change that only adds or changes a Python test file named test_<name>.py", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["apps/agent-runtime/image/test_relay.py"],
      newFlags: [],
    }),
  ).toEqual([]);
});

test("no-behaviour-change is refused for a change that adds a Python source file beside a Python test file, and names the source file", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: [
        "apps/agent-runtime/image/test_relay.py",
        "apps/agent-runtime/image/relay.py",
      ],
      newFlags: [],
    }),
  ).toEqual([
    "no-behaviour-change allows only tests and docs; these changed files are not: apps/agent-runtime/image/relay.py",
  ]);
});

test("no-behaviour-change is refused for latest_x.py, since a name that only ends in test_ is not a Python test file", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["apps/agent-runtime/image/latest_x.py"],
      newFlags: [],
    }),
  ).toEqual([
    "no-behaviour-change allows only tests and docs; these changed files are not: apps/agent-runtime/image/latest_x.py",
  ]);
});

test("no-behaviour-change is refused for test_data/x.py, since a folder named test_data is not a test file", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["test_data/x.py"],
      newFlags: [],
    }),
  ).toEqual([
    "no-behaviour-change allows only tests and docs; these changed files are not: test_data/x.py",
  ]);
});

test("with the identity source on, a Python source change passes when the Identity-test trailer names a changed test_<name>.py", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/relay.py", "src/test_relay.py"],
      newFlags: [],
      identity: { test: "src/test_relay.py" },
    }),
  ).toEqual([]);
});

test("with the identity source on, a Python source change is refused when the Identity-test trailer names a changed non-test .py file", () => {
  expect(
    patternFailures({
      pattern: "no-behaviour-change",
      changedPaths: ["src/relay.py", "src/other.py"],
      newFlags: [],
      identity: { test: "src/other.py" },
    }),
  ).toEqual([
    "no-behaviour-change changed src/relay.py, src/other.py, which are not a test or a doc, and the Identity-test trailer names src/other.py, which is not a test file; name a spec or test file",
  ]);
});
