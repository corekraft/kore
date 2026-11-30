import { describe, expect, it } from "vitest";
import { resumeHelp } from "./plan-resume-help.js";

// The resume's help record is data. These tests pin what it must say: that the comment is the only record the parked work
// leaves, that a stale check is reported, that a missing spawn environment is refused, and that its examples start with the
// command (ADR 0098).

describe("the plan resume help record", () => {
  it("states that the comment is the one Resume comment per issue, and that work prepared ahead opens no pull request", () => {
    const text = `${resumeHelp.purpose} ${resumeHelp.effects.detail}`;

    expect(text).toMatch(/one `## Resume` comment per issue/);
    expect(text).toMatch(/opens no pull request/);
  });

  it("gives examples that start with harness plan resume and say what they show", () => {
    expect(resumeHelp.examples.length).toBeGreaterThan(0);
    for (const example of resumeHelp.examples) {
      expect(example.command.startsWith("harness plan resume ")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("describes the issue flag and the operand in one line", () => {
    const issue = resumeHelp.flags["issue"] ?? "";
    expect(issue.trim()).not.toBe("");
    expect(issue).not.toMatch(/[\r\n]/);
    expect(resumeHelp.operand?.trim()).not.toBe("");
  });

  it("says the read reports a re-check when main has moved on, and the write refuses a missing spawn environment", () => {
    const exits = resumeHelp.exits.map((exit) => exit.meaning).join(" ");

    expect(exits).toMatch(/re-check needed/);
    expect(exits).toMatch(/harness session spawn/);
  });

  it("marks the write as the only mutation, and the read as read-only", () => {
    expect(resumeHelp.effects.kind).toBe("mutates");
    expect(resumeHelp.effects.detail).toMatch(/read only|reads only/);
  });

  it("gives exit 0 and exit 1 each once, with a meaning", () => {
    expect(resumeHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
    for (const exit of resumeHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });
});
