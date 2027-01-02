import { expect, test } from "vitest";
import { newRunName, runNamePattern } from "./run-name.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";

test("each new run name differs from the last, and matches the run name pattern", () => {
  const first = newRunName(commit);
  const second = newRunName(commit);
  expect(first).not.toEqual(second);
  expect(runNamePattern.test(first)).toBe(true);
  expect(runNamePattern.test(second)).toBe(true);
});
