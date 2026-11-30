import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The agent definitions, the pull request template and the write-adr and pin-upgrade skills name ADRs by
// number, never by file path (#2312). Where a reader must open an ADR, the text names the lookup command,
// `node skills/bin/harness.mjs adr show <NNNN>`, which prints the path from the number.

const ROOT = join(import.meta.dirname, "../../../..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

/** An ADR file path: a `decisions/` folder whose next name starts with a four-digit number and a dash. */
const ADR_PATH = /decisions\/\d{4}-/;

const FILES = [
  ".claude/agents/writer.md",
  ".claude/agents/judgment.md",
  ".claude/agents/advisor.md",
  ".claude/agents/judge.md",
  ".github/pull_request_template.md",
  "skills/write-adr/SKILL.md",
  "skills/write-adr/reference.md",
  "skills/pin-upgrade/references/chart-checks.md",
];

describe.each(FILES)("%s names ADRs by number, not by file path", (file) => {
  it("names no ADR file path, and says which line held it", () => {
    const offending = read(file)
      .split("\n")
      .filter((line) => ADR_PATH.test(line));
    expect(offending).toEqual([]);
  });
});

describe("the write-adr reference points at the lookup command where it needs a path", () => {
  it("names the command that prints ADR 0001's path, in place of its file path", () => {
    expect(read("skills/write-adr/reference.md")).toMatch(
      /ADR 0001 \(`node skills\/bin\/harness\.mjs adr show 0001`\) is the model\./,
    );
  });
});
