// The `plan-feature` repo skill (ADR 0192, #2204) over the real repository files: its worked example
// passes `plan graph-check --from` with the real rules, its SKILL.md runs that check before any issue
// is created or edited, and its link under .claude/skills points at it. Reads files only; nothing here
// reaches GitHub.
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { testHarness } from "../../src/testing/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const EXAMPLE = "skills/plan-feature/worked-example.json";
const SKILL = "skills/plan-feature/SKILL.md";

const read = (path: string) => readFileSync(join(repo, path), "utf8");

describe("plan-feature worked example", () => {
  it("passes graph-check --from with exit 0 and no GitHub call", async () => {
    const h = testHarness({
      files: { [`/work/tree/${EXAMPLE}`]: read(EXAMPLE) },
    });
    expect(await run(["plan", "graph-check", "--from", EXAMPLE], h.deps)).toBe(
      0,
    );
    expect(h.out()).toBe(
      "Critical path: 5 tickets deep: #9001 blocks #9002 blocks #9003 blocks #9005 blocks #9006; proof tail 2 links.\nNo findings.\n",
    );
    expect(h.runner.calls).toEqual([]);
  });
});

describe("plan-feature skill text", () => {
  it("runs graph-check --from before it names any gh issue create or edit", () => {
    const text = read(SKILL);
    const check = text.indexOf("plan graph-check --from");
    expect(check).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("gh issue create")).toBeGreaterThan(check);
    expect(text.indexOf("gh issue edit")).toBeGreaterThan(check);
  });
});

describe("plan-feature skill link", () => {
  it("is linked under .claude/skills to ../../skills/plan-feature, as the other skills are", () => {
    const link = join(repo, ".claude/skills/plan-feature");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readlinkSync(link)).toBe("../../skills/plan-feature");
  });
});
