import { describe, expect, it } from "vitest";
import { decisionAnswerHelp } from "./decision-answer-help.js";

// The decision answer help record is data. These tests pin what it must say: that the command mutates
// (it closes an issue), that --dry-run writes nothing, its exits, and that its examples name the command.

describe("the decision answer help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(decisionAnswerHelp.purpose.trim()).not.toBe("");
    expect(decisionAnswerHelp.when.trim()).not.toBe("");
    expect(decisionAnswerHelp.whenNot.trim()).not.toBe("");
  });

  it("says the command closes a decision on approve or option X, and that a rerun posts nothing twice", () => {
    expect(decisionAnswerHelp.purpose).toMatch(/approve/);
    expect(decisionAnswerHelp.purpose).toMatch(/option X/);
    expect(decisionAnswerHelp.purpose).toMatch(/posts nothing twice/);
  });

  it("says a reject closes the decision as not planned, affected not unblocked, and sends the direct dependents to triage", () => {
    expect(decisionAnswerHelp.purpose).toMatch(
      /reject closes the decision as not planned/,
    );
    expect(decisionAnswerHelp.purpose).toMatch(/affected, not unblocked/);
    expect(decisionAnswerHelp.purpose).toMatch(/needs-triage/);
  });

  it("does not say a tick runs it, since no tick calls the command yet", () => {
    expect(decisionAnswerHelp.when).not.toMatch(/tick/);
  });

  it("says it mutates, and that --dry-run writes nothing", () => {
    expect(decisionAnswerHelp.effects.kind).toBe("mutates");
    expect(decisionAnswerHelp.flags["dry-run"]).toMatch(/closing no issue/);
  });

  it("names the gh label list read that a hold or question makes, and no sentence runs into the next", () => {
    expect(decisionAnswerHelp.effects.detail).toMatch(/gh label list/);
    expect(decisionAnswerHelp.effects.detail).not.toMatch(/[a-z]\.[A-Z]/);
  });

  it("gives examples that start with harness decision answer and say what they show", () => {
    expect(decisionAnswerHelp.examples.length).toBeGreaterThan(0);
    for (const example of decisionAnswerHelp.examples) {
      expect(example.command.startsWith("harness decision answer")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("lists exits 0 and 1, each code once, with a meaning", () => {
    const codes = decisionAnswerHelp.exits.map((exit) => exit.code);
    expect(codes).toEqual([0, 1]);
    for (const exit of decisionAnswerHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("names only related commands that exist, each as decision <command>", () => {
    expect(decisionAnswerHelp.seeAlso).toEqual([
      "decision post",
      "decision two-way-digest",
    ]);
  });
});
