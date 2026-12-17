import { expect, test } from "vitest";
import * as appRelease from "./index.js";

test("the app-release barrel exposes exactly the bump checklist gate, its flag name, the checklist item checks, the merge through the judge and the checklist tool and registry adapter", () => {
  expect(Object.keys(appRelease).sort()).toEqual([
    "askChecklistTool",
    "bumpChecklistFlag",
    "checkAttestedRepository",
    "checkDiffScope",
    "checkDigestNotRejected",
    "checkFlagsDefaultOff",
    "checkRegistryHoldsDigest",
    "checkSafetyPattern",
    "checkSignatureAndAttestations",
    "checkSignerTrusted",
    "checkVersionGreater",
    "checklistItemsOn",
    "cosignSignaturePort",
    "craneRegistryPort",
    "gateBumpChecklist",
    "harnessMergeCommand",
    "mergeBumpWhenItemsPass",
    "runChecklistItem",
    "signatureChecksOn",
  ]);
});
