import { describe, expect, it } from "vitest";
import { gateActivation, parseDeclaration } from "./declaration.js";
import { auditDeclaration } from "./declaration-audit.js";

const body = (...lines: string[]) => lines.join("\n");

describe("parseDeclaration reads the activation value", () => {
  it("accepts Safety pattern: activation with an Idea line", () => {
    expect(
      parseDeclaration(body("Safety pattern: activation", "Idea: 0187")),
    ).toMatchObject({ ok: true, pattern: "activation", idea: "0187" });
  });
});

describe("gateActivation refuses activation while judge-activation is off", () => {
  it("refuses activation as an unknown safety pattern when the flag is off", () => {
    const declared = parseDeclaration("Safety pattern: activation");
    const gated = gateActivation(declared, false);
    expect(gated).toMatchObject({
      ok: false,
      reason: expect.stringContaining('Unknown safety pattern "activation"'),
    });
  });

  it("passes activation through unchanged when the flag is on", () => {
    const declared = parseDeclaration("Safety pattern: activation");
    expect(gateActivation(declared, true)).toEqual(declared);
  });

  it("leaves every other declaration unchanged, whatever the flag", () => {
    const declared = parseDeclaration("Safety pattern: feature-flagged");
    expect(gateActivation(declared, false)).toEqual(declared);
  });

  it("leaves a refused declaration refused, with its own reason", () => {
    const declared = parseDeclaration("Safety pattern: nonsense");
    expect(gateActivation(declared, true)).toEqual(declared);
  });
});

describe("auditDeclaration refuses the activation pattern while judge-activation is off", () => {
  const activationBody = "Idea: 0187\nSafety pattern: activation";

  it("fails the CI declaration audit for activation with the flag off", () => {
    expect(auditDeclaration(activationBody, false, false)).toMatchObject({
      ok: false,
    });
  });

  it("passes the CI declaration audit for activation with the flag on", () => {
    expect(auditDeclaration(activationBody, false, true)).toEqual({ ok: true });
  });
});
