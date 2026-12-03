import { beforeEach, describe, expect, it, vi } from "vitest";
import { unquotedTag } from "./guard-heredoc-tag.js";
import { block } from "./guard-verdict.js";

vi.mock("./guard-verdict.js");

beforeEach(() => {
  vi.mocked(block).mockImplementation((rule, message) => ({
    action: "block",
    rule,
    message: `[guard:${rule}] ${message}`,
  }));
});

const REPORT =
  "node skills/bin/harness.mjs session report --outcome done --summary -";

describe("unquotedTag: an unquoted heredoc tag is refused with the quoted form to retype", () => {
  it("names the refused opener, the quoted tag to retype, and where the tag goes", () => {
    expect(unquotedTag(REPORT, "EOF")).toEqual({
      action: "block",
      rule: "unquoted-heredoc-tag",
      message:
        "[guard:unquoted-heredoc-tag] `node skills/bin/harness.mjs session report --outcome done --summary - <<EOF` is refused: its heredoc tag is unquoted, so the shell expands `$(...)` and backticks in the body and runs them. Instead, quote the tag, which makes the body data: `node skills/bin/harness.mjs session report --outcome done --summary - <<'EOF'`, then the body, then `EOF` alone on its last line.",
    });
  });

  it("builds the same refusal for any tag, quoting that tag in both places", () => {
    expect(
      unquotedTag("node skills/bin/harness.mjs decision post brief", "END"),
    ).toHaveProperty(
      "message",
      "[guard:unquoted-heredoc-tag] `node skills/bin/harness.mjs decision post brief <<END` is refused: its heredoc tag is unquoted, so the shell expands `$(...)` and backticks in the body and runs them. Instead, quote the tag, which makes the body data: `node skills/bin/harness.mjs decision post brief <<'END'`, then the body, then `END` alone on its last line.",
    );
  });

  it("never lists the generic reads, which do not fix an unquoted tag", () => {
    expect(unquotedTag(REPORT, "EOF")).toHaveProperty(
      "message",
      expect.not.stringContaining("reads it allows"),
    );
  });
});
