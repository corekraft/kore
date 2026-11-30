import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportShell, unquotedReport } from "./guard-role-allow.js";
import { shellOutsideBodies, unquotedOpener } from "./guard-heredoc.js";
import { unquotedTag } from "./guard-heredoc-tag.js";

// Every module the allowlist imports is a collaborator outside the unit, so each is mocked (ADR 0098).
vi.mock("./guard-heredoc.js");
vi.mock("./guard-heredoc-tag.js");
vi.mock("./guard-role-reads.js");
vi.mock("./guard-role-writes.js");
vi.mock("./guard-shell.js");
vi.mock("./guard-verdict.js");

const REPORT =
  "node skills/bin/harness.mjs session report --outcome done --summary -";
const QUOTED = `${REPORT} <<'EOF'\nThe verdict cites \`src/a.ts:3\` and $(not run)\nEOF`;
const ALLOWED = ["session report", "judge diff"];
const HINT = {
  action: "block" as const,
  rule: "role-read-only",
  message: "the quoted form to retype",
};

beforeEach(() => {
  vi.mocked(unquotedOpener).mockReturnValue(undefined);
  vi.mocked(unquotedTag).mockReturnValue(HINT);
  vi.mocked(shellOutsideBodies).mockReturnValue(REPORT);
});

describe("unquotedReport: an unquoted heredoc tag on a report the role may run is refused with the quoted form", () => {
  it("returns the unquoted-tag refusal for the report's command and tag", () => {
    vi.mocked(unquotedOpener).mockReturnValue({
      harness: "session report",
      command: REPORT,
      tag: "EOF",
    });

    expect(unquotedReport(`${REPORT} <<EOF\n$(id)\nEOF`, ALLOWED)).toBe(HINT);
    expect(unquotedTag).toHaveBeenCalledWith(REPORT, "EOF");
  });

  it("returns nothing for a report the role's harness list does not name", () => {
    vi.mocked(unquotedOpener).mockReturnValue({
      harness: "decision post",
      command: "node skills/bin/harness.mjs decision post brief",
      tag: "EOF",
    });

    expect(unquotedReport("x <<EOF", ALLOWED)).toBeUndefined();
    expect(unquotedTag).not.toHaveBeenCalled();
  });

  it("returns nothing for a quoted heredoc, which is not the unquoted shape", () => {
    expect(unquotedReport(QUOTED, ALLOWED)).toBeUndefined();
    expect(unquotedTag).not.toHaveBeenCalled();
  });
});

describe("reportShell: a quoted report's body is data, so the shell is the command outside it", () => {
  it("reads the command through the body parse and returns the shell it gives", () => {
    expect(reportShell(QUOTED)).toBe(REPORT);
    expect(shellOutsideBodies).toHaveBeenCalledWith(QUOTED);
  });
});
