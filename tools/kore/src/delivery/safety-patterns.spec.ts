import { expect, test } from "vitest";
import { ACCEPTED_PATTERNS, SAFETY_PATTERNS } from "./safety-patterns.js";

test("the safety patterns of a flag are the four names of the rule", () => {
  expect([...SAFETY_PATTERNS]).toEqual([
    "no-behaviour-change",
    "feature-flagged",
    "dark-launched",
    "expand-contract",
  ]);
});

test("the accepted patterns are the four safety patterns and branch-by-abstraction, in that order", () => {
  expect([...ACCEPTED_PATTERNS]).toEqual([
    "no-behaviour-change",
    "feature-flagged",
    "dark-launched",
    "expand-contract",
    "branch-by-abstraction",
  ]);
});
