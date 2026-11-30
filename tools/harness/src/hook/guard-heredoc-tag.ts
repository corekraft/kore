// The refusal for an unquoted heredoc tag on a session report or a decision post (#2736). The shell expands an unquoted
// body, so the refusal names the quoted form to retype instead of the generic reads a refused role is given.
import { block, type Finding } from "./guard-verdict.js";

/** The refusal for `command <<tag`: it names `command <<'tag'` to retype, and where the tag closes the body. */
export const unquotedTag = (command: string, tag: string): Finding =>
  block(
    "role-read-only",
    `\`${command} <<${tag}\` is refused: its heredoc tag is unquoted, so the shell expands \`$(...)\` and backticks in the body and runs them. ` +
      `Instead, quote the tag, which makes the body data: \`${command} <<'${tag}'\`, then the body, then \`${tag}\` alone on its last line.`,
  );
