import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const writer = readFileSync(join(ROOT, ".claude/agents/writer.md"), "utf8");

function numberedSteps(text: string): string[] {
  return text.split("\n\n").filter((block) => /^\d+\. /.test(block));
}

describe("the pr check step of the writer definition", () => {
  it("tells a writer to run pr check only after pr open", () => {
    const open = writer.indexOf("node skills/bin/harness.mjs pr open");
    const check = writer.indexOf("node skills/bin/harness.mjs pr check <pr>");
    expect(open).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(open);
  });
});

describe("the numbered steps of the writer definition", () => {
  it("keeps every step to 80 words or fewer", () => {
    const steps = numberedSteps(writer);
    expect(steps.length).toBeGreaterThan(0);
    const longer = steps
      .filter((step) => step.split(/\s+/).length > 80)
      .map((step) => step.slice(0, 60));
    expect(longer).toEqual([]);
  });
});
