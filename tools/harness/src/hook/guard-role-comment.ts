import { block, type Finding } from "./guard-verdict.js";

const WRITER_ROLES = new Set(["writer"]);
const BODY_FLAGS = new Set(["--body", "--body-file", "-b", "-F"]);

const MESSAGE =
  "A comment or a pull request body typed by hand with gh carries no `sender:` line, so it reads as the owner's. " +
  "Instead, write a pull request body with `node skills/bin/harness.mjs pr body <pr> --body-file <path>`, which writes the sender line, and message a session with `node skills/bin/harness.mjs session send <name> --message <text>`.";

const postsComment = (args: readonly string[]): boolean =>
  (args[0] === "issue" || args[0] === "pr") && args[1] === "comment";

const editsBody = (args: readonly string[]): boolean =>
  args[0] === "pr" &&
  args[1] === "edit" &&
  args.some((arg) => BODY_FLAGS.has(arg.split("=")[0] ?? ""));

export function checkRoleComment(
  name: string,
  args: string[],
  role: string | undefined,
): Finding {
  if (name !== "gh" || !WRITER_ROLES.has(role ?? "")) {
    return null;
  }
  return postsComment(args) || editsBody(args)
    ? block("role-bare-comment", MESSAGE)
    : null;
}
