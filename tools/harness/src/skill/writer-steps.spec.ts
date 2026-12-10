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

function stepStarting(opening: string): string {
  return numberedSteps(writer).find((step) => step.includes(opening)) ?? "";
}

describe("the evidence workflow in the writer definition", () => {
  it("tells a writer that pr open runs its checks in the evidence workflow while the flag is on", () => {
    expect(stepStarting("**Open the PR.**")).toContain(
      "With the `evidence-on-actions` flag on, the checks run in the evidence workflow instead",
    );
  });

  it("tells a writer that a rerun of pr evidence waits for the workflow, and that a fork head runs with --args-json", () => {
    expect(stepStarting("**Rerun evidence after each push.**")).toContain(
      `A fork head is refused by the flag's workflow, so with the flag on run \`pr evidence <pr> --args-json '["--run","<command>","--test","<command>","--diagram","<Mermaid text>"]'\` on this host, where a --diagram value is Mermaid text, not a file.`,
    );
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
