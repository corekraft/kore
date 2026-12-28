import { expect, test } from "vitest";
import { patternFailures, strongestPattern } from "./safety-pattern.js";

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

test("a flag turn-on that changes no file of the app is accepted", () => {
  expect(
    patternFailures({ pattern: "activation", changedPaths: [], newFlags: [] }),
  ).toEqual([]);
});

test("a flag turn-on that changes a source file of the app is refused, naming the file and the way out", () => {
  expect(
    patternFailures({
      pattern: "activation",
      changedPaths: ["src/app.ts", "src/app.spec.ts"],
      newFlags: [],
      owner: "this commit",
    }),
  ).toEqual([
    "activation only turns a flag on, and this commit also changes src/app.ts; put the change in its own pull request with the safety pattern that fits it",
  ]);
});
