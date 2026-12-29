import { expect, test, vi } from "vitest";
import * as flag from "./index.js";
import { unprovenFlags, unprovenLine } from "./audit.js";
import { platformWindows } from "./app-window-store.js";
import { recordAppFlagWindow } from "./app-window-writer.js";
import { proofEnvironments } from "./proof-names-switch.js";
import { FlagError, environments, readOverlay, withFlagOn } from "./overlay.js";
import { findProof, isWaiverRefusal } from "./proof.js";
import { activationProof } from "./activation-gate.js";
import { parseCharts, renderCharts } from "./recorded-lock.js";
import { parseReleaseLock } from "./release-lock.js";

vi.mock("./app-window-store.js");
vi.mock("./app-window-writer.js");
vi.mock("./audit.js");
vi.mock("./clearance.js");
vi.mock("./dated-proofs.js");
vi.mock("./manifest.js");
vi.mock("./overlay.js");
vi.mock("./progress.js");
vi.mock("./progress-text.js");
vi.mock("./proof.js");
vi.mock("./proof-names-switch.js");
vi.mock("./recorded-lock.js");
vi.mock("./release-lock.js");
vi.mock("./requirements.js");
vi.mock("./retire-manifest.js");
vi.mock("./retire-overlay.js");
vi.mock("./retire-references.js");
vi.mock("./retire-verdict.js");
vi.mock("./verdict-configmap.js");
vi.mock("./verdict-manifest-file.js");

const BARREL_NAMES = [
  "ACTIVATION_RECORDS",
  "FLAG_MANIFEST",
  "FLAG_STAGES",
  "FlagError",
  "LOCAL_ENVIRONMENT",
  "MEASUREMENT_PROOF",
  "activationLabels",
  "activationProof",
  "activationProofWithRunGate",
  "assertMayTurnOn",
  "clearanceAccepted",
  "clearanceProof",
  "datedProofs",
  "environments",
  "exitAfterCleanupTicket",
  "findProof",
  "flagRequires",
  "flagStatePath",
  "isRunRefusal",
  "isWaiverRefusal",
  "measurementAccepted",
  "measuringLine",
  "measuringRule",
  "mirrorReturnNotice",
  "outcomeEnvironments",
  "outcomeFields",
  "parseActivationRecords",
  "parseCharts",
  "parseManifest",
  "parseReleaseLock",
  "pickActivationProof",
  "platformWindows",
  "proofAudit",
  "progressOf",
  "readManifest",
  "readManifestText",
  "readOverlay",
  "recordAppFlagWindow",
  "requiresIn",
  "returnOnNotice",
  "rolloutGhOf",
  "liveRunFlags",
  "lockJudge",
  "namedBy",
  "namesOf",
  "nonprodClearanceAccepted",
  "nonprodProof",
  "openStageClockTicket",
  "proofEnvironments",
  "proofMeasuringRule",
  "recordedProofs",
  "remainingReferences",
  "renderCharts",
  "renderProgress",
  "keepsLocalEntry",
  "retireRefusals",
  "retirementEnvironments",
  "serviceFlagKeysToRemove",
  "stageClockGhOf",
  "unprovenFlags",
  "unprovenLine",
  "VERDICT_CONFIGMAP_NAMESPACE",
  "VPS_ENVIRONMENT",
  "vpsLine",
  "vpsUnprovenFlags",
  "waivedLine",
  "writeActivationRecord",
  "withActivationRecord",
  "withFlagOn",
  "withoutFlag",
  "withoutManifestEntry",
  "withRetiredMark",
  "renderVerdictConfigMap",
  "writeVerdictManifest",
].sort();

test("the flag barrel exposes exactly the overlay, proof, audit, app window, verdict ConfigMap, retirement and activation record entry points", () => {
  expect(Object.keys(flag).sort()).toEqual(BARREL_NAMES);
});

test("the flag barrel re-exports the app window store and writer, not copies", () => {
  expect(flag.platformWindows).toBe(platformWindows);
  expect(flag.recordAppFlagWindow).toBe(recordAppFlagWindow);
});

test("the flag barrel re-exports each module's own function, not a copy", () => {
  expect(flag.FlagError).toBe(FlagError);
  expect(flag.environments).toBe(environments);
  expect(flag.readOverlay).toBe(readOverlay);
  expect(flag.withFlagOn).toBe(withFlagOn);
  expect(flag.findProof).toBe(findProof);
  expect(flag.activationProof).toBe(activationProof);
  expect(flag.isWaiverRefusal).toBe(isWaiverRefusal);
  expect(flag.parseCharts).toBe(parseCharts);
  expect(flag.renderCharts).toBe(renderCharts);
  expect(flag.parseReleaseLock).toBe(parseReleaseLock);
  expect(flag.unprovenFlags).toBe(unprovenFlags);
  expect(flag.unprovenLine).toBe(unprovenLine);
  expect(flag.proofEnvironments).toBe(proofEnvironments);
});
