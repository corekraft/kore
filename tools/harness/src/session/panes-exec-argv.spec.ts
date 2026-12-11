import { describe, expect, it } from "vitest";
import { sessionNameOf } from "./panes-exec-argv.js";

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
