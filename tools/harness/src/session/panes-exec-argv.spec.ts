import { describe, expect, it } from "vitest";
import { inlineBriefOf, sessionNameOf } from "./panes-exec-argv.js";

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

describe("sessionNameOf names the pane of a session exec launch whose brief is in its brief file", () => {
  it("names the session when the one operand points at the brief file of that session", () => {
    expect(sessionNameOf([...SHAPE, POINTER])).toBe("issue-1");
  });

  it("names no session when the operand is the brief itself, which is passed inline", () => {
    expect(sessionNameOf([...SHAPE, INLINE_BRIEF])).toBeUndefined();
  });

  it("names no session when the pointer names the brief file of another session", () => {
    const other = POINTER.replace("issue-1.md", "issue-2.md");

    expect(sessionNameOf([...SHAPE, other])).toBeUndefined();
  });

  it("names no session when an extra argument follows the brief", () => {
    expect(sessionNameOf([...SHAPE, POINTER, "--extra"])).toBeUndefined();
  });

  it("names no session when a session flag is missing or out of order", () => {
    const outOfOrder = [
      "node",
      "/repo/skills/bin/harness.mjs",
      "session",
      "exec",
      "--model",
      "claude-sonnet-5-5",
      "--role",
      "issue",
      "--effort",
      "high",
      "--name",
      "issue-1",
      POINTER,
    ];

    expect(sessionNameOf(outOfOrder)).toBeUndefined();
  });

  it("names no session for a launch of another shape", () => {
    expect(
      sessionNameOf(["env", "KORE_ROLE=lead", "claude", "--agent", "lead"]),
    ).toBeUndefined();
  });

  it("names no session for a launch that runs another bundle than harness.mjs", () => {
    const other = SHAPE.map((item) =>
      item === "/repo/skills/bin/harness.mjs" ? "/repo/other/tool.mjs" : item,
    );

    expect(sessionNameOf([...other, POINTER])).toBeUndefined();
  });
});

describe("inlineBriefOf finds the brief a session exec launch passes on its command line", () => {
  it("returns the session name, the brief and the argv that passes it inline", () => {
    expect(inlineBriefOf([...SHAPE, INLINE_BRIEF])).toEqual({
      name: "issue-1",
      brief: INLINE_BRIEF,
      argv: [...SHAPE, INLINE_BRIEF],
    });
  });

  it("returns nothing for a brief that the launch reads from its brief file", () => {
    expect(inlineBriefOf([...SHAPE, POINTER])).toBeUndefined();
  });

  it("returns nothing for a launch with no brief operand", () => {
    expect(inlineBriefOf(SHAPE)).toBeUndefined();
  });

  it("returns nothing for a held launch, which passes the hold flag and sends its brief after a model check", () => {
    expect(inlineBriefOf([...SHAPE, "--hold"])).toBeUndefined();
  });

  it("returns nothing for a launch of another shape, or with no argv", () => {
    expect(inlineBriefOf(["env", "KORE_ROLE=lead", "claude"])).toBeUndefined();
    expect(inlineBriefOf(undefined)).toBeUndefined();
  });
});
