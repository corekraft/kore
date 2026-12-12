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
  it("tells a writer that pr open runs its checks on this host while evidence-in-ci is off", () => {
    expect(stepStarting("**Open the PR.**")).toContain(
      "With `evidence-in-ci` off, pr open runs the checks here.",
    );
  });

  it("tells a writer that pr open runs its checks in the evidence workflow only while evidence-in-ci and evidence-on-actions are both on", () => {
    expect(stepStarting("**Open the PR.**")).toContain(
      "With `evidence-in-ci` and `evidence-on-actions` both on in the local overlay, the checks run in the evidence workflow,",
    );
  });

  it("tells a writer that the workflow refuses a code or contract PR only while evidence-in-ci and evidence-on-actions are both on", () => {
    expect(stepStarting("**Code and contract PRs.**")).toContain(
      "with `evidence-in-ci` and `evidence-on-actions` on, its workflow run refuses the same way.",
    );
  });

  it("tells a writer that a fork head runs pr evidence with --args-json on this host", () => {
    expect(stepStarting("**Rerun evidence after each push.**")).toContain(
      `A fork head is refused by the workflow, so with \`evidence-on-actions\` on, as the local overlay has it, run \`pr evidence <pr> --args-json '["--run","<command>","--test","<command>","--diagram","<Mermaid text>"]'\` on this host, where a --diagram value is Mermaid text, not a file.`,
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

describe("the GitHub text rule in the writer definition", () => {
  it("tells a writer to post GitHub text through pr body and session send, not a bare gh comment", () => {
    expect(writer).toContain(
      "Never post GitHub text with a bare `gh issue comment`, `gh pr comment` or `gh pr edit --body`: its text carries no sender line, so the guard warns on it. Write a pull request body with `node skills/bin/harness.mjs pr body`, and message a session with `node skills/bin/harness.mjs session send`.",
    );
  });
});
