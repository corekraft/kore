import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The researcher and challenger prompts name the decision post commands (ADR 0191, #2599). Each step that
// posts names the command, its stdin form and the refusals the agent should expect, and says nothing
// about a command that lands later.

const ROOT = join(import.meta.dirname, "../../../..");
const read = (file: string) =>
  readFileSync(join(ROOT, ".claude/agents", file), "utf8");

const researcher = read("researcher.md");
const challenger = read("challenger.md");

/** The line that tells the agent how to post: step 8 of the researcher, step 6 of the challenger. */
const postStep = (prompt: string, number: number) =>
  prompt.split("\n").find((line) => line.startsWith(`${number}. `)) ?? "";

describe("the researcher prompt posts its brief through decision post brief", () => {
  const step = postStep(researcher, 10);

  it("names the brief command, with the brief on stdin through a quoted heredoc", () => {
    expect(step).toContain("node skills/bin/harness.mjs decision post brief");
    expect(step).toContain("stdin");
    expect(step).toContain("<<'EOF'");
  });

  it("lists the nine brief headings the command reads, so the brief is complete", () => {
    for (const heading of [
      "Question",
      "Declared category",
      "Options",
      "Evidence links",
      "Recommendation",
      "Two-way-door tests",
      "What was tried to make it reversible",
      "Unblocks",
      "Recommended default and its date, or none",
    ]) {
      expect(step).toContain(heading);
    }
  });

  it("says the command refuses an incomplete brief and files nothing", () => {
    expect(step).toMatch(/names each missing field/);
    expect(step).toMatch(/files nothing/);
  });

  it("says a session with no spawn-recorded role or model is refused", () => {
    expect(step).toMatch(/harness session spawn/);
  });

  it("never says the posting command lands later", () => {
    expect(researcher).not.toMatch(/separate change/);
    expect(researcher).not.toMatch(/until it exists/);
  });

  it("keeps its model and effort", () => {
    expect(researcher).toMatch(/^model: claude-haiku-5-5$/m);
    expect(researcher).toMatch(/^effort: high$/m);
  });
});

describe("the challenger prompt posts its verdict through decision post verdict", () => {
  const step = postStep(challenger, 6);

  it("names the verdict command with --issue <n>, and the verdict on stdin through a quoted heredoc", () => {
    expect(step).toContain(
      "node skills/bin/harness.mjs decision post verdict --issue <n>",
    );
    expect(step).toContain("stdin");
    expect(step).toContain("<<'EOF'");
  });

  it("names --outside-product for a challenge from the context map alone", () => {
    expect(step).toContain("--outside-product");
    expect(step).toMatch(/context map/);
  });

  it("lists the four verdict headings the command reads", () => {
    for (const heading of [
      "Route",
      "Two-way-door tests",
      "Strongest counter-argument",
      "Escalates",
    ]) {
      expect(step).toContain(heading);
    }
  });

  it("says the command refuses a verdict from the same model, from the author, or from a non-challenger", () => {
    expect(step).toMatch(/model equals the brief's/);
    expect(step).toMatch(/brief author's session/);
    expect(step).toMatch(/not a challenger/);
  });

  it("never says the posting command lands later", () => {
    expect(challenger).not.toMatch(/separate change/);
    expect(challenger).not.toMatch(/until it exists/);
  });

  it("keeps its model and effort", () => {
    expect(challenger).toMatch(/^model: claude-sonnet-5-5$/m);
    expect(challenger).toMatch(/^effort: high$/m);
  });
});
