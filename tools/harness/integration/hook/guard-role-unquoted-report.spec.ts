import { describe, expect, it } from "vitest";
import { decide } from "../../src/testing/index.js";

const REPORT_LINE =
  "node skills/bin/harness.mjs session report --outcome done --summary -";

describe("a reader's unquoted session report is refused with the quoted-tag refusal, through the real opener and role list", () => {
  it("names the quoted tag to retype for an unquoted report with plain body text", async () => {
    const command = `${REPORT_LINE} <<EOF\nThe verdict is fine\nEOF`;

    expect(
      await decide({
        agent_type: "reader",
        tool_name: "Bash",
        tool_input: { command },
      }),
    ).toEqual({
      action: "block",
      rule: "role-read-only",
      message: `[guard:role-read-only] \`${REPORT_LINE} <<EOF\` is refused: its heredoc tag is unquoted, so the shell expands \`$(...)\` and backticks in the body and runs them. Instead, quote the tag, which makes the body data: \`${REPORT_LINE} <<'EOF'\`, then the body, then \`EOF\` alone on its last line.`,
    });
  });
});
