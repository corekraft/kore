import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyAudit } from "../guardrail/index.js";
import { scan } from "./retro-scan.js";

vi.mock("../guardrail/index.js", () => ({ classifyAudit: vi.fn() }));
vi.mock("./retro-marker.js", () => ({ windowStart: vi.fn(() => 0) }));
vi.mock("./retro-locations.js", () => ({
  RuleLocations: vi.fn(function () {
    return { add: vi.fn(), sorted: vi.fn(() => ({})) };
  }),
}));
vi.mock("./retro-bare.js", () => ({
  BareTally: vi.fn(function () {
    return {
      add: vi.fn(),
      report: vi.fn(() => ({ perSession: {}, perRole: {} })),
    };
  }),
}));
vi.mock("./retro-main-tally.js", () => ({
  MainSessionTally: vi.fn(function () {
    return {
      add: vi.fn(),
      report: vi.fn(() => ({
        sessions: 0,
        pollMinutes: 0,
        paneReads: 0,
        signedSends: 0,
        rawSends: 0,
      })),
    };
  }),
}));

vi.mock("./retro-session.js", () => ({ SessionAnalysis: vi.fn() }));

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

beforeEach(() => {
  vi.mocked(classifyAudit).mockReset();
});

describe("scan hands a ledger-counted rule to the classifier, and lists it when the classifier says promotable", () => {
  it("classifies the ledger's warnings and heeded count, and lists the rule as promotable", async () => {
    vi.mocked(classifyAudit).mockReturnValue("promotable");

    const report = await scan([], { ledgerAudits: [figures(5, 5)] });

    expect(classifyAudit).toHaveBeenCalledWith(5, 5);
    expect(report.rules.promotable).toContain(RULE);
  });

  it("does not list the rule when the classifier says it is not yet promotable", async () => {
    vi.mocked(classifyAudit).mockReturnValue("insufficient-evidence");

    const report = await scan([], { ledgerAudits: [figures(4, 4)] });

    expect(classifyAudit).toHaveBeenCalledWith(4, 4);
    expect(report.rules.promotable).not.toContain(RULE);
  });

  it("does not list the rule when an overridden warning reaches the classifier as not heeded", async () => {
    vi.mocked(classifyAudit).mockReturnValue("not-promotable");

    const report = await scan([], { ledgerAudits: [figures(5, 4)] });

    expect(classifyAudit).toHaveBeenCalledWith(5, 4);
    expect(report.rules.promotable).not.toContain(RULE);
  });

  it("reports the rule's row with the ledger's counts and the classifier's status", async () => {
    vi.mocked(classifyAudit).mockReturnValue("promotable");

    const report = await scan([], { ledgerAudits: [figures(5, 5)] });

    expect(report.rules.audit).toContainEqual(
      expect.objectContaining({
        rule: RULE,
        status: "promotable",
        warnings: 5,
        heeded: 5,
        overridden: 0,
        unresolved: 0,
        sessions: 5,
      }),
    );
  });
});

describe("scan carries the upstream gate's false positives and sample into its audit row", () => {
  it("lists the rule's false positives and sample beside its figures, and no sample for a rule without one", async () => {
    vi.mocked(classifyAudit).mockReturnValue("not-promotable");

    const report = await scan([], {
      auditRules: [RULE, "bare-glob"],
      ledgerAudits: [
        {
          ...figures(3, 0),
          rule: "judge-upstream-gate",
          falsePositives: 1,
          sample: "false positive",
        },
      ],
    });

    expect(report.rules.audit).toContainEqual(
      expect.objectContaining({
        rule: "judge-upstream-gate",
        warnings: 3,
        heeded: 0,
        falsePositives: 1,
        sample: "false positive",
      }),
    );
    const bare = report.rules.audit.find((r) => r.rule === "bare-glob");
    expect(bare).not.toHaveProperty("sample");
  });
});
