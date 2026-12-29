export { FlagError, environments, readOverlay, withFlagOn } from "./overlay.js";
export type { Overlay } from "./overlay.js";
export { proofEnvironments } from "./proof-names-switch.js";
export {
  LOCAL_ENVIRONMENT,
  clearanceAccepted,
  nonprodClearanceAccepted,
} from "./clearance.js";
export { nonprodProof } from "./nonprod-proof.js";
export { parseManifest } from "./manifest.js";
export {
  FLAG_MANIFEST,
  assertMayTurnOn,
  flagRequires,
  requiresIn,
} from "./requirements.js";
export { remainingReferences } from "./retire-references.js";
export type { Reference } from "./retire-references.js";
export { withoutManifestEntry } from "./retire-manifest.js";
export { withRetiredMark } from "./retire-mark.js";
export { withoutFlag } from "./retire-overlay.js";
export {
  keepsLocalEntry,
  retireRefusals,
  retirementEnvironments,
} from "./retire-verdict.js";
export type { RetireEnvironment, RetireFacts } from "./retire-verdict.js";
export { platformWindows } from "./app-window-store.js";
export { recordAppFlagWindow } from "./app-window-writer.js";
export type { AppWindowInput } from "./app-window-writer.js";
export {
  renderVerdictConfigMap,
  VERDICT_CONFIGMAP_NAMESPACE,
} from "./verdict-configmap.js";
export type {
  ConfigMapManifest,
  VerdictConfigMapInput,
} from "./verdict-configmap.js";
export { writeVerdictManifest } from "./verdict-manifest-file.js";
export type {
  VerdictManifestInput,
  VerdictManifestResult,
  VerdictManifestStore,
  VerdictManifestWriter,
} from "./verdict-manifest-file.js";
export {
  activationProof,
  activationProofWithRunGate,
  pickActivationProof,
  type ProofPick,
} from "./activation-gate.js";
export { isRunRefusal } from "./run-gate.js";
export type { OutcomeRecords } from "./outcome-records.js";
export type { OutcomeEnvironment } from "./environment-names.js";
export { namedBy, namesOf } from "./environment-names.js";
export { outcomeEnvironments } from "./outcome-environments.js";
export {
  clearanceProof,
  findProof,
  liveRunFlags,
  isWaiverRefusal,
  lines as outcomeFields,
  lockJudge,
  recordedProofs,
} from "./proof.js";
export { datedProofs } from "./dated-proofs.js";
export { exitAfterCleanupTicket } from "./cleanup-ticket-activation.js";
export type { DatedProof } from "./dated-proofs.js";
export { readManifest, readManifestText } from "./manifest.js";
export type { FlagKind, ManifestEntry } from "./manifest.js";
export { flagStatePath } from "./app-flag-state.js";
export { serviceFlagKeysToRemove } from "./service-flag-release.js";
export { progressOf } from "./progress.js";
export type {
  ExcludedFlag,
  FlagRow,
  ProgressInput,
  ProgressReport,
} from "./progress.js";
export { renderProgress } from "./progress-text.js";
export type { ActivationProof, Proof, ProofSource } from "./proof.js";
export {
  MEASUREMENT_PROOF,
  measuringRule,
  proofMeasuringRule,
} from "./measurement.js";
export { measurementAccepted } from "./measurement-flag.js";
export { parseCharts, renderCharts } from "./recorded-lock.js";
export type { RecordedChart } from "./recorded-lock.js";
export { parseReleaseLock } from "./release-lock.js";
export type { ReleaseLock } from "./release-lock.js";
export {
  VPS_ENVIRONMENT,
  proofAudit,
  measuringLine,
  unprovenFlags,
  unprovenLine,
  vpsLine,
  vpsUnprovenFlags,
  waivedLine,
} from "./audit.js";
export type { ProofAudit, UnprovenFlag, WaivedFlag } from "./audit.js";
export {
  ACTIVATION_RECORDS,
  activationLabels,
  parseActivationRecords,
  withActivationRecord,
  writeActivationRecord,
} from "./activation-records.js";
export type { ActivationRecord } from "./activation-records.js";
export { mirrorReturnNotice } from "./notice-mirror.js";
export type { ReturnNotice } from "./notice-mirror.js";
export { rolloutGhOf } from "./rollout-gh.js";
export { returnOnNotice } from "./notice-return.js";
export type {
  ReturnCallOutcome,
  ReturnOptions,
  SeriesInput,
  SeriesResult,
} from "./notice-return.js";
export { openStageClockTicket } from "./stage-clock-ticket-open.js";
export type {
  StageClockTicket,
  StageClockTicketGh,
} from "./stage-clock-ticket-open.js";
export { FLAG_STAGES } from "./manifest.js";
export { stageClockGhOf } from "./stage-clock-gh.js";
export type { FlagStage } from "./manifest.js";
