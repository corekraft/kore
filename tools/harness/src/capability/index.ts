// The capability domain's public surface: the status run, the production evidence source, the repository tree it reads, and the decided-by ADR resolver the flow ladder reads too (ADR 0193, #2281, #2414).
export { capabilityStatus } from "./command.js";
export { decidedByStatuses } from "./adr-statuses.js";
export type { AdrDeps, AdrStatuses } from "./adr-statuses.js";
export type {
  StatusDeps,
  StatusMode,
  StatusReport,
  StatusResult,
  StatusRow,
} from "./command.js";
export { capabilityCheck } from "./check.js";
export type { CapabilityProblems } from "./check.js";
export { evidenceSource } from "./source.js";
export type { SourceInput } from "./source.js";
export { repositoryTree } from "./tree.js";
