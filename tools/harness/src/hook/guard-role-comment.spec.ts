import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkRoleComment } from "./guard-role-comment.js";
import { block } from "./guard-verdict.js";

vi.mock("./guard-verdict.js");

const MESSAGE =
  "A comment or a pull request body typed by hand with gh carries no `sender:` line, so it reads as the owner's. " +
  "Instead, write a pull request body with `node skills/bin/harness.mjs pr body <pr> --body-file <path>`, which writes the sender line, and message a session with `node skills/bin/harness.mjs session send <name> --message <text>`.";

beforeEach(() => {
  vi.mocked(block).mockReset();
  vi.mocked(block).mockImplementation((rule: string, message: string) => ({
    action: "block" as const,
    rule,
    message,
  }));
});

describe("checkRoleComment: a writer's bare gh comment or body edit (role-bare-comment)", () => {
  it.each([
    [
      "gh issue comment with --body",
      ["issue", "comment", "2104", "--body", "hi"],
    ],
    [
      "gh issue comment with --body-file",
      ["issue", "comment", "2104", "--body-file", "note.md"],
    ],
    ["gh pr comment with --body", ["pr", "comment", "12", "--body", "hi"]],
    ["gh pr comment with no body flag", ["pr", "comment", "12"]],
    ["gh pr edit with --body", ["pr", "edit", "12", "--body", "hi"]],
    ["gh pr edit with a glued --body=", ["pr", "edit", "12", "--body=hi"]],
    [
      "gh pr edit with --body-file",
      ["pr", "edit", "12", "--body-file", "body.md"],
    ],
    ["gh pr edit with -b", ["pr", "edit", "12", "-b", "hi"]],
    ["gh pr edit with -F", ["pr", "edit", "12", "-F", "body.md"]],
  ])(
    "refuses a writer's %s, naming pr body and session send as the fix",
    (_form, args) => {
      expect(checkRoleComment("gh", args, "writer")).toEqual({
        action: "block",
        rule: "role-bare-comment",
        message: MESSAGE,
      });
      expect(block).toHaveBeenCalledWith("role-bare-comment", MESSAGE);
    },
  );
});

describe("checkRoleComment: what it leaves alone", () => {
  it.each([
    [
      "gh pr edit that changes the title only",
      "gh",
      ["pr", "edit", "12", "--title", "x"],
    ],
    [
      "gh pr edit that adds a label",
      "gh",
      ["pr", "edit", "12", "--add-label", "harness"],
    ],
    ["gh pr view with --comments", "gh", ["pr", "view", "12", "--comments"]],
    [
      "gh issue view with --comments",
      "gh",
      ["issue", "view", "2104", "--comments"],
    ],
    ["gh issue list", "gh", ["issue", "list", "--label", "ready-for-agent"]],
    [
      "a harness pr body write",
      "node",
      ["skills/bin/harness.mjs", "pr", "body", "12", "--body", "hi"],
    ],
    ["an echo that names a comment", "echo", ["gh", "pr", "comment", "12"]],
  ])("allows a writer's %s", (_form, name, args) => {
    expect(checkRoleComment(name, args, "writer")).toBeNull();
    expect(block).not.toHaveBeenCalled();
  });

  it.each([
    ["the judge", "judge"],
    ["the decision page role", "decision-page"],
    ["a session with no role", undefined],
  ])(
    "allows a bare gh comment from %s, since the rule binds the writer only",
    (_who, role) => {
      expect(
        checkRoleComment("gh", ["pr", "comment", "12", "--body", "hi"], role),
      ).toBeNull();
      expect(block).not.toHaveBeenCalled();
    },
  );
});
