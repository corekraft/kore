import { block, type Finding } from "./guard-verdict.js";

export const unquotedTag = (command: string, tag: string): Finding =>
  block(
    "role-read-only",
    `\`${command} <<${tag}\` is refused: its heredoc tag is unquoted, so the shell expands \`$(...)\` and backticks in the body and runs them. ` +
      `Instead, quote the tag, which makes the body data: \`${command} <<'${tag}'\`, then the body, then \`${tag}\` alone on its last line.`,
  );
