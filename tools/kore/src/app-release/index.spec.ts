import { expect, test } from "vitest";
import * as appRelease from "./index.js";

test("the app-release barrel exposes exactly the bump checklist gate, its flag name and the checklist item checks", () => {
  expect(Object.keys(appRelease).sort()).toEqual([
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
    "gateBumpChecklist",
    "runChecklistItem",
    "signatureChecksOn",
  ]);
});
