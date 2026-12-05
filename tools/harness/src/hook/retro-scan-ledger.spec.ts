import { describe, expect, it } from "vitest";
import { scan } from "./retro-scan.js";

const RULE = "judge-charter-review";

function figures(warnings: number, heeded: number) {
  return {
    rule: RULE,
    warnings,
    heeded,
    overridden: warnings - heeded,
    unresolved: 0,
  };
}

describe("scan lists a ledger-counted rule as promotable only after five warnings, all heeded", () => {
  it("lists the rule as promotable with five warnings, every one heeded", async () => {
    const report = await scan([], { ledgerAudits: [figures(5, 5)] });

    expect(report.rules.promotable).toContain(RULE);
  });

  it("does not list the rule with four warnings, however many were heeded", async () => {
    const report = await scan([], { ledgerAudits: [figures(4, 4)] });

    expect(report.rules.promotable).not.toContain(RULE);
  });

  it("does not list the rule when one of five warnings was overridden", async () => {
    const report = await scan([], { ledgerAudits: [figures(5, 4)] });

    expect(report.rules.promotable).not.toContain(RULE);
  });

  it("reports the rule's row with the ledger's counts and its status", async () => {
    const report = await scan([], { ledgerAudits: [figures(5, 5)] });

    expect(report.rules.audit).toContainEqual(
      expect.objectContaining({
        rule: RULE,
        status: "promotable",
        warnings: 5,
        heeded: 5,
        overridden: 0,
        unresolved: 0,
      }),
    );
  });
});
