import { describe, expect, it } from "vitest";
import { gateNone, parseDeclaration } from "./declaration.js";

const body = (...lines: string[]) => lines.join("\n");

const REASON = "No safety pattern fits a bug fix in the judge's parser.";

describe("parseDeclaration reads the none value", () => {
  it("accepts Safety pattern: none with exactly one Reason line, and reads the reason", () => {
    expect(
      parseDeclaration(
        body("Safety pattern: none", `Reason: ${REASON}`, "Idea: #193"),
      ),
    ).toEqual({
      ok: true,
      pattern: "none",
      idea: "#193",
      expandStep: undefined,
      reason: REASON,
    });
  });

  it("reads no reason for a pattern that is not none, and does not require one", () => {
    expect(
      parseDeclaration("Safety pattern: no-behaviour-change"),
    ).toMatchObject({ ok: true, pattern: "no-behaviour-change" });
  });
});

describe("parseDeclaration refuses a malformed none", () => {
  it("fails none with no Reason line, naming the field to add", () => {
    const result = parseDeclaration("Safety pattern: none");
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("Reason:");
  });

  it("fails none with two Reason lines, even when both are the same", () => {
    const result = parseDeclaration(
      body("Safety pattern: none", `Reason: ${REASON}`, `Reason: ${REASON}`),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("exactly one Reason");
  });

  it("fails none with a blank Reason line", () => {
    expect(
      parseDeclaration(body("Safety pattern: none", "Reason:   ")),
    ).toMatchObject({ ok: false });
  });

  it("fails a Reason line of more than one sentence", () => {
    const result = parseDeclaration(
      body(
        "Safety pattern: none",
        "Reason: The fix is small. It touches only the parser.",
      ),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("one sentence");
  });

  it("accepts a one-sentence Reason that ends with a full stop", () => {
    expect(
      parseDeclaration(body("Safety pattern: none", `Reason: ${REASON}`)),
    ).toMatchObject({ ok: true, pattern: "none" });
  });

  it("fails an Expand step line on none, as it does on every other pattern but expand-contract", () => {
    const result = parseDeclaration(
      body("Safety pattern: none", `Reason: ${REASON}`, "Expand step: #547"),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain(
      "Expand step applies only to expand-contract",
    );
  });

  it("ignores a Reason line inside an HTML comment, as the template's example does", () => {
    expect(
      parseDeclaration(
        body(
          "Safety pattern: none",
          "<!-- Reason: one sentence saying why no pattern fits -->",
          `Reason: ${REASON}`,
        ),
      ),
    ).toMatchObject({ ok: true, reason: REASON });
  });
});

describe("gateNone keeps none an unknown pattern while the flag is off", () => {
  const declared = parseDeclaration(
    body("Safety pattern: none", `Reason: ${REASON}`),
  );

  it("refuses none as an unknown pattern while the flag is off", () => {
    expect(gateNone(declared, false)).toMatchObject({
      ok: false,
      reason: expect.stringContaining(
        'Unknown safety pattern "none"',
      ) as unknown,
    });
  });

  it("passes none through once the flag is on", () => {
    expect(gateNone(declared, true)).toEqual(declared);
  });

  it("passes every other pattern through whether the flag is on or off", () => {
    const other = parseDeclaration("Safety pattern: feature-flagged");
    expect(gateNone(other, false)).toEqual(other);
    expect(gateNone(other, true)).toEqual(other);
  });

  it("passes a refusal through unchanged", () => {
    const refused = parseDeclaration("Closes #1");
    expect(gateNone(refused, false)).toEqual(refused);
  });
});
