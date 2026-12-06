import { describe, expect, it } from "vitest";
import { auditDeclaration, frictionOf } from "./declaration-audit.js";

const REASON = "Reason: No pattern fits a bug fix in the judge's parser.";

const noneBody = ["Summary.", "", REASON, "Safety pattern: none"].join("\n");

const flaggedBody = [
  "Summary.",
  "",
  "Safety pattern: feature-flagged",
  "Idea: #193",
].join("\n");

describe("auditDeclaration refuses none while the flag is off", () => {
  it("refuses none as an unknown pattern when the flag is off", () => {
    expect(auditDeclaration(noneBody, false)).toMatchObject({
      ok: false,
      reason: expect.stringContaining(
        'Unknown safety pattern "none"',
      ) as unknown,
    });
  });

  it("refuses none by default, so the flag must be read to accept it", () => {
    expect(auditDeclaration(noneBody)).toMatchObject({ ok: false });
  });

  it("accepts none once the flag is on, when its line is the last line", () => {
    expect(auditDeclaration(noneBody, true)).toEqual({ ok: true });
  });

  it("still requires the Safety pattern line to be the last line for none", () => {
    const misplaced = [
      "Summary.",
      "",
      "Safety pattern: none",
      REASON,
      "Idea: #193",
    ].join("\n");
    expect(auditDeclaration(misplaced, true)).toMatchObject({ ok: false });
  });
});

describe("frictionOf names the declaration events a body makes", () => {
  it("names none-declared when the body declares none", () => {
    expect(frictionOf(noneBody)).toEqual(["none-declared"]);
  });

  it("names pattern-false when the body says its declared pattern does not hold", () => {
    expect(
      frictionOf(
        [
          "Summary.",
          "",
          "The declared pattern does not hold for this fix.",
          "",
          "Safety pattern: feature-flagged",
        ].join("\n"),
      ),
    ).toEqual(["pattern-false"]);
  });

  it("names both when none is declared and the body says the nearest pattern is false", () => {
    expect(
      frictionOf(
        [
          "feature-flagged does not hold here.",
          "",
          REASON,
          "Safety pattern: none",
        ].join("\n"),
      ),
    ).toEqual(["none-declared", "pattern-false"]);
  });

  it("names nothing for a body that declares a pattern it stands behind", () => {
    expect(frictionOf(flaggedBody)).toEqual([]);
  });

  it("ignores the phrase inside an HTML comment, as the template does", () => {
    expect(
      frictionOf(
        [
          "<!-- the pattern does not hold when a fix is unflagged -->",
          "Safety pattern: feature-flagged",
        ].join("\n"),
      ),
    ).toEqual([]);
  });
});
