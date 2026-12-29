import { describe, expect, it } from "vitest";
import { declarationLineIn, isDeclarationLine } from "./declaration-lines.js";

describe("isDeclarationLine reads each declaration line and the Evidence heading as reserved", () => {
  it.each([
    "Refs #9559",
    "Closes #9559",
    "Idea: 9188",
    "Expand step: #9000",
    "Reason: the ticket names no pattern",
    "Pattern override: owner-main said yes",
    "No flag: judge-pattern-none",
    "Live run: 9559 on kore-vps",
    "Decision: #9559",
    "Safety pattern: no-behaviour-change",
    "## Evidence",
  ])("reserves the line %s", (line) => {
    expect(isDeclarationLine(line)).toBe(true);
  });

  it("leaves a line of prose that only mentions a declaration out of the reserved lines", () => {
    expect(
      isDeclarationLine("The override line is written above Safety."),
    ).toBe(false);
  });
});

describe("declarationLineIn finds a declaration line outside a fenced block only", () => {
  it("returns the index of a declaration line that stands in plain text", () => {
    expect(
      declarationLineIn(["Head: x", "Pattern override: stray", "more"], 0, 3),
    ).toBe(1);
  });

  it("returns -1 for a declaration-looking line inside a fenced block", () => {
    expect(declarationLineIn(["```", "Decision: quoted", "```"], 0, 3)).toBe(
      -1,
    );
  });

  it("closes a fenced block whose closing fence ends in a carriage return, so a later stray line is found", () => {
    const lines = [
      "```\r",
      "Decision: quoted\r",
      "```\r",
      "Pattern override: stray\r",
    ];

    expect(declarationLineIn(lines, 0, 4)).toBe(3);
  });
});
