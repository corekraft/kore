import { expect, test } from "vitest";
import * as appRelease from "./index.js";

test("the app-release barrel exposes exactly the bump checklist gate, its flag name, the checklist item checks, the merge through the judge, the checklist tool and registry adapter, the revert watch flag and its reader, and the revert target check and its flag reader", () => {
  expect(Object.keys(appRelease).sort()).toEqual([
    "askChecklistTool",
    "bumpChecklistFlag",
    "checkAttestedRepository",
    "checkDiffScope",
    "checkDigestNotRejected",
    "checkFlagsDefaultOff",
    "checkRegistryHoldsDigest",
    "checkRevertTarget",
    "checkSafetyPattern",
    "checkSignatureAndAttestations",
    "checkSignerTrusted",
    "checkVersionGreater",
    "checklistItemsOn",
    "cosignSignaturePort",
    "craneRegistryPort",
    "harnessMergeCommand",
    "mergeBumpWhenItemsPass",
    "revertTargetOn",
    "revertWatchFlag",
    "revertWatchOn",
    "runChecklistItem",
    "signatureChecksOn",
  ]);
});
