import { describe, expect, it } from "vitest";
import { checkRole } from "./guard-role.js";

const bash = (role: string, command: string) =>
  checkRole(role, "Bash", { command }, "/repo");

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

  it("allows a quoted session send heredoc, whose body is data", () => {
    expect(
      bash(
        "reader",
        "node skills/bin/harness.mjs session send peer-1 <<'EOF'\nrun `ls` and $(x)\nEOF",
      ),
    ).toBeNull();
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
});
