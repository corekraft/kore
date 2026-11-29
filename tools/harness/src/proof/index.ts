// The proof domain: the pure parts of `proof rehearse`, which compare a flag-off render with main's and build the rehearsal's evidence record (plan 18, Step 7).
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
