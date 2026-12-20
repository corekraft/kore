export { attachmentGate } from "./attachment/deploy-gate.js";
export { attachmentEnabled, attachmentFlag } from "./attachment/flag.js";
export { knownDomainsUnder } from "./attachment/known-domains.js";
export type { ProductDeclaration } from "./attachment/model.js";
export type { AttachmentRecord } from "./attachment/record.js";
export {
  ServiceRecordRequestReader,
  type ServiceFiles,
} from "./attachment/request-reader.js";
export { memoryStore, type RecordStore } from "./attachment/store.js";
export {
  serviceStatusCommand,
  type StatusCommandResult,
} from "./attachment/status-command.js";
