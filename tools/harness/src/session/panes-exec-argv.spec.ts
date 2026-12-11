import { describe, expect, it } from "vitest";
import { inlineBriefOf } from "./panes-exec-argv.js";

const BRIEF_PATH = "/repo/.kore/brief/issue-1.md";
const POINTER = `Your brief is longer than one command line can carry, so it is in ${BRIEF_PATH}. Read that file in full and do the work it describes.`;
const SHAPE = [
  "node",
  "/repo/skills/bin/harness.mjs",
  "session",
  "exec",
  "--role",
  "issue",
  "--model",
  "claude-sonnet-5-5",
  "--effort",
  "high",
  "--name",
  "issue-1",
];
const INLINE_BRIEF = "Work the ticket and do not print the lead's notes";

describe("inlineBriefOf names the brief that a session exec launch passes inline", () => {
  it("names the pane, its brief and its argv when the one operand is the brief itself", () => {
    expect(inlineBriefOf([...SHAPE, INLINE_BRIEF])).toEqual({
      name: "issue-1",
      brief: INLINE_BRIEF,
      argv: [...SHAPE, INLINE_BRIEF],
    });
  });

  it("names no brief when the operand already points at the brief file", () => {
    expect(inlineBriefOf([...SHAPE, POINTER])).toBeUndefined();
  });

  it("names no brief for a held launch, which passes the hold flag", () => {
    expect(inlineBriefOf([...SHAPE, "--hold"])).toBeUndefined();
  });

  it("names no brief for an empty operand, so the pane stays manual", () => {
    expect(inlineBriefOf([...SHAPE, ""])).toBeUndefined();
  });

  it("names no brief for a launch of another shape", () => {
    expect(
      inlineBriefOf(["env", "KORE_ROLE=lead", "claude", "--agent", "lead"]),
    ).toBeUndefined();
  });

  it("names no brief for a launch with no argv", () => {
    expect(inlineBriefOf(undefined)).toBeUndefined();
  });
});
