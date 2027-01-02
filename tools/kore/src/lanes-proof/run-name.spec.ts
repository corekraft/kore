import { expect, test } from "vitest";
import { newRunName } from "./run-name.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";

test("two runs of one commit get different project names", () => {
  const first = newRunName(commit);
  const second = newRunName(commit);
  expect(first).not.toEqual(second);
  expect(first.startsWith("lanes-proof-3f9a1c2d4e5f-")).toBe(true);
  expect(second.startsWith("lanes-proof-3f9a1c2d4e5f-")).toBe(true);
});

test("a run name refuses a commit that is not a full 40-character SHA, and says how to print it", () => {
  expect(() => newRunName("3f9a1c2")).toThrow(
    'A run needs a full commit of 40 lowercase hex characters, not "3f9a1c2". Run `git rev-parse HEAD` to print it.',
  );
});
