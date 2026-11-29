// The proof domain: `proof rehearse` at a head commit, which compares a flag-off render with main's and builds the rehearsal's evidence record (plan 18, Step 7).
export { ProofError } from "./error.js";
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
