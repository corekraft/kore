import { describe, expect, it } from "vitest";
import { checkRole } from "./guard-role.js";

const bash = (role: string, command: string) =>
  checkRole(role, "Bash", { command }, "/repo");

const SUBSTITUTION = {
  action: "block",
  message: expect.stringContaining("A command substitution"),
};

const UNQUOTED_TAG = {
  action: "block",
  message: expect.stringContaining("its heredoc tag is unquoted"),
};

const REPORT_LINE =
  "node skills/bin/harness.mjs session report --outcome done --summary -";

describe("a read-only role's session report heredoc is data, not shell", () => {
  it("allows a quoted heredoc whose body holds backticks and $( ) text", () => {
    const command =
      "node skills/bin/harness.mjs session report --outcome done --summary - <<'EOF'\nThe verdict cites `src/a.ts:3` and $(not run)\nsrc/b.ts:9 | rule | `x`\nEOF";

    expect(bash("reader", command)).toBeNull();
  });

  it("allows a quoted plan heredoc whose body would read as commands", () => {
    const command =
      'node skills/bin/harness.mjs session report --outcome done --plan - <<\'EOF\'\n{"stop":{"reason":"rm -rf x"}}\nEOF';

    expect(bash("reader", command)).toBeNull();
  });

  it("refuses a substitution in the command before the heredoc", () => {
    expect(bash("reader", "echo $(id) <<'EOF'\nx\nEOF")).toMatchObject(
      SUBSTITUTION,
    );
  });

  it("refuses a substitution in an unquoted heredoc body, which the shell would run", () => {
    expect(
      bash(
        "reader",
        "node skills/bin/harness.mjs session report --outcome done --summary - <<EOF\n$(id)\nEOF",
      ),
    ).toMatchObject(UNQUOTED_TAG);
  });

  it("refuses an unquoted report with plain body text, naming the quoted tag to retype", () => {
    expect(
      bash("reader", `${REPORT_LINE} <<EOF\nThe verdict is fine\nEOF`),
    ).toEqual({
      action: "block",
      rule: "role-read-only",
      message: `[guard:role-read-only] \`${REPORT_LINE} <<EOF\` is refused: its heredoc tag is unquoted, so the shell expands \`$(...)\` and backticks in the body and runs them. Instead, quote the tag, which makes the body data: \`${REPORT_LINE} <<'EOF'\`, then the body, then \`EOF\` alone on its last line.`,
    });
  });

  it("allows a quoted session send heredoc, whose body is data", () => {
    expect(
      bash(
        "reader",
        "node skills/bin/harness.mjs session send peer-1 <<'EOF'\nrun `ls` and $(x)\nEOF",
      ),
    ).toBeNull();
  });
});

describe("a read-only role's heredoc hides no write unless it is an allowed session report", () => {
  const REPORT = "node skills/bin/harness.mjs session report --summary -";

  it.each([
    ["a quoted opener inside a string", "cat \"<<'EOF'\"\ntee out\nEOF"],
    ["a parameter expansion", "echo ${x:-<<'EOF'}\ntee out\nEOF"],
    ["a legacy arithmetic expansion", "echo $[1<<'EOF']\ntee out\nEOF"],
    ["a conditional expression", "[[ a <<'EOF' ]]\ntee out\nEOF"],
    ["arithmetic", "echo $((1<<'EOF'))\ntee out\nEOF"],
    ["an ANSI-C quoted string", "echo $'x'<<'EOF'\ntee out\nEOF"],
    ["a ;-chained opener", "ls; cat <<'EOF'\ntee out\nEOF"],
    ["a command that reads the body", "bash <<'EOF'\ntee out\nEOF"],
    [
      "a report segment chained to another command",
      `${REPORT} <<'EOF'; ls\ntee out\nEOF`,
    ],
    [
      "a report segment preceded by another command",
      `ls; ${REPORT} <<'EOF'\ntee out\nEOF`,
    ],
    ["a report segment on a later line", `ls\n${REPORT} <<'EOF'\ntee out\nEOF`],
    [
      "a second opener on the report line",
      `${REPORT} <<'EOF' <<'END'\ntee out\nEOF`,
    ],
    [
      "a redirection on the report line",
      `${REPORT} > out <<'EOF'\nx\nEOF\ntee out`,
    ],
  ])("refuses a write hidden after %s", (_name, command) => {
    expect(bash("reader", command)).toMatchObject({
      action: "block",
      rule: "role-read-only",
    });
  });

  it("refuses a write placed after a heredoc's terminator", () => {
    expect(
      bash(
        "reader",
        "node skills/bin/harness.mjs session report --outcome done --summary - <<'EOF'\nx\nEOF\ntee out",
      ),
    ).toMatchObject({ action: "block", rule: "role-read-only" });
  });
});

const BRIEF = "node skills/bin/harness.mjs decision post brief";
const VERDICT =
  "node skills/bin/harness.mjs decision post verdict --issue 12 --outside-product";
const MARKDOWN =
  "### Question\n- [ ] Which path?\nThe brief cites `src/a.ts:3` and $(not run)\nEOF";

describe("a decision-brief role's decision post heredoc is data, not shell", () => {
  it("lets a researcher post a brief whose body holds markdown and backticks", () => {
    expect(bash("researcher", `${BRIEF} <<'EOF'\n${MARKDOWN}`)).toBeNull();
  });

  it("lets a challenger post a verdict with plain word arguments", () => {
    expect(bash("challenger", `${VERDICT} <<'EOF'\n${MARKDOWN}`)).toBeNull();
  });

  it("refuses the same brief from a reader, which is given no decision post", () => {
    expect(bash("reader", `${BRIEF} <<'EOF'\n${MARKDOWN}`)).toMatchObject({
      action: "block",
      rule: "role-read-only",
    });
  });

  it("refuses a researcher's write on the line after the brief's terminator", () => {
    expect(
      bash("researcher", `${BRIEF} <<'EOF'\n${MARKDOWN}\ntouch x`),
    ).toMatchObject({ action: "block", rule: "role-read-only" });
  });

  it("refuses a researcher's write chained after the brief's terminator", () => {
    expect(
      bash("researcher", `${BRIEF} <<'EOF'\n${MARKDOWN}\n; touch x`),
    ).toMatchObject({ action: "block", rule: "role-read-only" });
  });

  it("refuses a substitution in an unquoted brief body, which the shell would run", () => {
    expect(bash("researcher", `${BRIEF} <<EOF\n$(id)\nEOF`)).toMatchObject(
      UNQUOTED_TAG,
    );
  });

  it("refuses a brief with a quoted argument, which is not the plain shape", () => {
    expect(bash("researcher", `${BRIEF} "a b" <<'EOF'\nx\nEOF`)).toMatchObject({
      action: "block",
      rule: "role-read-only",
    });
  });
});
