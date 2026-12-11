import { describe, expect, it } from "vitest";
import type { ManifestEntry } from "../flag/index.js";
import type { ChangedFile } from "./diff.js";
import {
  outcomeOf,
  retiredFlagsOf,
  retirementMismatch,
  retirementRefusals,
  type RetirementFacts,
  unrelatedDropsOf,
  unrelatedMismatch,
  unrelatedOverlayDropsOf,
} from "./retire-precheck.js";

const FLAG = "ingress-agentgateway";
const OTHER = "vps-only-flag";
const OVERLAY = "infra/environments/local/environment.yaml";
const CATALOG = "infra/catalog/flags.yaml";

const fileWith = (
  path: string,
  removed: string[],
  added: string[] = [],
): ChangedFile => ({
  path,
  previousPath: path,
  status: "modified",
  deleted: false,
  added,
  addedLines: [],
  removed: removed.length,
  netRemoved: removed.length,
  after: [],
  trail: [
    ...removed.map((text) => ({
      kind: "removed" as const,
      text,
      start: false,
    })),
    ...added.map((text) => ({ kind: "added" as const, text, start: false })),
  ],
});

const entry = (overrides: Partial<ManifestEntry> = {}): ManifestEntry => ({
  name: FLAG,
  kind: "feature",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
  ...overrides,
});

const ready: RetirementFacts = {
  flag: FLAG,
  mode: "removed",
  ruleOn: true,
  onAtBase: true,
  entry: entry(),
  activated: true,
  outcome: "proven",
  expandStep: 547,
  expandMerged: true,
  overlayAtHead: true,
};

describe("retiredFlagsOf", () => {
  it("names a flag that the diff removes from both the local overlay and the catalog", () => {
    const files = [
      fileWith(OVERLAY, [`    "${FLAG}": true,`]),
      fileWith(CATALOG, [
        `    { "name": "${FLAG}", "kind": "feature", "applies": ["local"] },`,
      ]),
    ];
    expect(retiredFlagsOf(files)).toEqual([FLAG]);
  });

  it("ignores a flag the diff edits in both files, because the edit keeps it", () => {
    const files = [
      fileWith(OVERLAY, [`    "${FLAG}": true,`], [`    "${FLAG}": true`]),
      fileWith(
        CATALOG,
        [`    { "name": "${FLAG}", "kind": "feature", "applies": ["local"] },`],
        [`    { "name": "${FLAG}", "kind": "feature", "applies": ["local"] }`],
      ),
    ];
    expect(retiredFlagsOf(files)).toEqual([]);
  });

  it("ignores a flag the diff removes from the overlay but keeps in the catalog", () => {
    expect(
      retiredFlagsOf([fileWith(OVERLAY, [`    "${FLAG}": true,`])]),
    ).toEqual([]);
  });
});

describe("retirementRefusals", () => {
  it("accepts a retirement whose every condition holds", () => {
    expect(retirementRefusals(ready)).toEqual([]);
  });

  it("refuses the deletion of a harness flag, which keeps its catalog entry marked retired", () => {
    expect(
      retirementRefusals({
        ...ready,
        entry: entry({ kind: "harness" }),
      }),
    ).toEqual([expect.stringContaining("marking its catalog entry retired")]);
  });

  it("refuses a retirement while flag-retire-local is off at the base", () => {
    expect(retirementRefusals({ ...ready, ruleOn: false })).toEqual([
      expect.stringContaining("flag-retire-local is off in the local overlay"),
    ]);
  });

  it("refuses a retirement of a flag that is off in the local overlay at the base", () => {
    expect(retirementRefusals({ ...ready, onAtBase: false })).toEqual([
      expect.stringContaining("is off in the local overlay at the base"),
    ]);
  });

  it("refuses a retirement of a flag that the base catalog does not declare", () => {
    expect(retirementRefusals({ ...ready, entry: undefined })).toEqual([
      expect.stringContaining("has no entry in the flag catalog at the base"),
    ]);
  });

  it("refuses a retirement of an environment flag", () => {
    expect(
      retirementRefusals({ ...ready, entry: entry({ kind: "environment" }) }),
    ).toEqual([expect.stringContaining("is an environment flag")]);
  });

  it("refuses a flag that the catalog marks as not applying to local", () => {
    expect(
      retirementRefusals({
        ...ready,
        entry: entry({ notApplicable: ["local"] }),
      }),
    ).toEqual([expect.stringContaining("does not apply to local")]);
  });

  it("refuses a retirement with no recorded activation of the flag in local", () => {
    expect(retirementRefusals({ ...ready, activated: false })).toEqual([
      expect.stringContaining("has no recorded activation in local"),
    ]);
  });

  it("refuses a retirement that names no expand step", () => {
    expect(
      retirementRefusals({
        ...ready,
        expandStep: undefined,
        expandMerged: false,
      }),
    ).toEqual([expect.stringContaining("names no expand step")]);
  });

  it("refuses a retirement whose expand step has not merged", () => {
    expect(retirementRefusals({ ...ready, expandMerged: false })).toEqual([
      expect.stringContaining(
        "expand step on the Expand step line is not merged",
      ),
    ]);
  });
});

describe("retirementRefusals for an outcome that does not prove the flag", () => {
  it.each([
    ["unrecorded", "no idea record at the head records an outcome for"],
    ["elsewhere", "the idea records at the head record an outcome for"],
    ["unconfirmed", "the local outcome for"],
  ] as const)(
    "refuses a retirement whose outcome at the head is %s",
    (outcome, reason) => {
      expect(retirementRefusals({ ...ready, outcome })).toEqual([
        expect.stringContaining(`${reason} ${FLAG}`),
      ]);
    },
  );
});

describe("retirementRefusals for a local proof that the main chart lock refused", () => {
  it("names each reason the local proof was refused, that precheck reads no chart lock, and what to correct", () => {
    const reasons = retirementRefusals({
      ...ready,
      outcome: "unconfirmed",
      proofRefused: ["a Charts line names no lock kind"],
    });
    expect(reasons).toEqual([
      expect.stringContaining("a Charts line names no lock kind"),
    ]);
    expect(reasons[0]).toContain("precheck reads no chart lock");
    expect(reasons[0]).toContain("correct the outcome record");
  });
});

describe("unrelatedDropsOf", () => {
  it("names a catalog entry the diff removes that no retired flag covers", () => {
    const files = [
      fileWith(CATALOG, [
        `    { "name": "${OTHER}", "kind": "feature", "applies": ["vps"] },`,
      ]),
    ];
    expect(unrelatedDropsOf(files, [FLAG])).toEqual([OTHER]);
  });

  it("names no catalog entry when the only removal is the retired flag", () => {
    const files = [
      fileWith(CATALOG, [
        `    { "name": "${FLAG}", "kind": "feature", "applies": ["local"] },`,
      ]),
    ];
    expect(unrelatedDropsOf(files, [FLAG])).toEqual([]);
  });

  it("names no catalog entry the diff only rewrites, because the entry is kept", () => {
    const files = [
      fileWith(
        CATALOG,
        [`    { "name": "${OTHER}", "kind": "feature", "applies": ["vps"] },`],
        [
          `    { "name": "${OTHER}", "kind": "feature", "applies": ["vps", "local"] },`,
        ],
      ),
    ];
    expect(unrelatedDropsOf(files, [FLAG])).toEqual([]);
  });
});

describe("unrelatedOverlayDropsOf", () => {
  const VPS_OVERLAY = "infra/environments/vps/environment.yaml";

  it("names a catalog flag that an environment overlay removes, when no retirement covers it", () => {
    const files = [fileWith(VPS_OVERLAY, [`    "${OTHER}": true,`])];
    expect(unrelatedOverlayDropsOf(files, [FLAG], [OTHER, FLAG])).toEqual([
      OTHER,
    ]);
  });

  it("names no flag that an overlay removes and adds back in the same diff", () => {
    const files = [
      fileWith(
        VPS_OVERLAY,
        [`    "${OTHER}": true,`],
        [`    "${OTHER}": false,`],
      ),
    ];
    expect(unrelatedOverlayDropsOf(files, [FLAG], [OTHER])).toEqual([]);
  });

  it("names no key that the catalog does not declare, such as a setting", () => {
    const files = [fileWith(VPS_OVERLAY, [`    "hostname": "x",`])];
    expect(unrelatedOverlayDropsOf(files, [FLAG], [OTHER])).toEqual([]);
  });

  it("names no retired flag that the local overlay removes", () => {
    const files = [fileWith(OVERLAY, [`    "${FLAG}": true,`])];
    expect(unrelatedOverlayDropsOf(files, [FLAG], [FLAG])).toEqual([]);
  });
});

describe("unrelatedMismatch", () => {
  it("names each unrelated removal, from the catalog or an overlay, and says which step retires it", () => {
    const message = unrelatedMismatch([OTHER, "second-flag"]);
    expect(message).toContain(
      `removes ${OTHER}, second-flag from the flag catalog or an environment overlay`,
    );
    expect(message).toContain("retire each flag in its own contract step");
  });
});

describe("retirementMismatch", () => {
  it("names each refused flag with its reasons in the expand-contract mismatch", () => {
    expect(
      retirementMismatch([
        { flag: FLAG, reasons: ["first reason", "second reason"] },
      ]),
    ).toBe(
      `expand-contract, but the retirement of ${FLAG} is refused: first reason; second reason`,
    );
  });
});

describe("outcomeOf", () => {
  const record = (fields: Record<string, string>) =>
    new Map(Object.entries({ Flag: FLAG, Environment: "local", ...fields }));

  it("reports a proven outcome when the flag's local proof is recorded", () => {
    expect(outcomeOf(FLAG, true, [record({})])).toBe("proven");
  });

  it("reports an unrecorded outcome when no record names the flag", () => {
    expect(outcomeOf(FLAG, false, [])).toBe("unrecorded");
  });

  it("reports an elsewhere outcome when only another environment names the flag", () => {
    expect(outcomeOf(FLAG, false, [record({ Environment: "vps" })])).toBe(
      "elsewhere",
    );
  });

  it("reports an unconfirmed outcome when the local record does not confirm the flag", () => {
    expect(outcomeOf(FLAG, false, [record({ Result: "refuted" })])).toBe(
      "unconfirmed",
    );
  });
});
