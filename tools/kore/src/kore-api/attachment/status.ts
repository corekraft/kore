import type { AttachmentRecord, AttachmentState } from "./record.js";

export interface StatusRow {
  product: string;
  environment: string;
  state: AttachmentState;
  domain: string | null;
}

export function statusRows(records: readonly AttachmentRecord[]): StatusRow[] {
  return records.map((record) => ({
    product: record.product,
    environment: record.environment,
    state: record.state,
    domain: record.domain ?? null,
  }));
}
