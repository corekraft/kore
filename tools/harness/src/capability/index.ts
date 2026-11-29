// The capability domain's public surface: the status run, the production evidence source and the repository tree it reads (ADR 0193, #2281).
export { capabilityStatus } from "./command.js";
export type {
  StatusDeps,
  StatusMode,
  StatusReport,
  StatusResult,
  StatusRow,
} from "./command.js";
export { evidenceSource } from "./source.js";
export type { SourceInput } from "./source.js";
export { repositoryTree } from "./tree.js";
