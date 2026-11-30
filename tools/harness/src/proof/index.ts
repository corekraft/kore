// The proof domain: `proof rehearse` at a head commit, which compares a flag-off render with main's and builds the rehearsal's evidence record (plan 18, Step 7), and `proof slots`, which orders the rehearsed flags for a kore-vps bring-up (ADR 0194).
export { ProofError } from "./error.js";
export {
  slotCandidates,
  type OpenPull,
  type SlotInputs,
} from "./slots-candidates.js";
export { chainOf, type Chain, type ChainGraph } from "./slots-chain.js";
export { readRehearsals, summaryOf } from "./slots-records.js";
export {
  MAX_BRING_UP,
  planSlots,
  type BringUp,
  type Exclusion,
  type RehearsalSummary,
  type SlotCandidate,
  type SlotPlan,
} from "./slots.js";
export {
  compareRenders,
  type ObjectChange,
  type ObjectRef,
  type RenderComparison,
} from "./render-compare.js";
export {
  buildRehearsalRecord,
  type RehearsalInput,
  type RehearsalRecord,
} from "./rehearsal-record.js";
export {
  rehearseFlag,
  type RehearseDeps,
  type RehearseRequest,
  type RehearseResult,
} from "./rehearse.js";
