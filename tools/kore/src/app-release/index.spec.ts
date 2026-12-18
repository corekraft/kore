import { expect, test } from "vitest";
import * as appRelease from "./index.js";

test("the app-release barrel exposes exactly the bump checklist gate, its flag name, the checklist item checks, the merge through the judge, the checklist tool and registry adapter, the revert watch flag and its reader, the revert target check, the revert window and its reader, the revert watch decision, the revert plan and the rejected list writer, the revert pass, the queue flag and its reader, the change scope check, the flag state change check, and the delivery queue order", () => {
  expect(Object.keys(appRelease).sort()).toEqual([
    "askChecklistTool",
    "bumpChecklistFlag",
    "checkAttestedRepository",
    "checkChangeScope",
    "checkDiffScope",
    "checkDigestNotRejected",
    "checkFlagStateChange",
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
    "decideRevertWatch",
    "effectiveWindowMinutes",
    "harnessMergeCommand",
    "mergeBumpWhenItemsPass",
    "orderQueue",
    "planRevert",
    "queueFlag",
    "queueOn",
    "revertWatchFlag",
    "revertWatchOn",
    "revertWindowOn",
    "runChecklistItem",
    "runRevertPass",
    "signatureChecksOn",
    "withRejectedDigest",
  ]);
});
