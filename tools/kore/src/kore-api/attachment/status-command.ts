import type { AttachmentRecord } from "./record.js";
import { type StatusRow, statusRows } from "./status.js";

export interface StatusCommandResult {
  code: number;
  text: string;
}

export type RowReader = (records: readonly AttachmentRecord[]) => StatusRow[];

export function serviceStatusCommand(
  name: string,
  records: readonly AttachmentRecord[],
  readRows: RowReader = statusRows,
): StatusCommandResult {
  const own = records.filter((record) => record.member === name);
  if (own.length === 0) {
    return {
      code: 1,
      text: `No attachment records for service ${name}. Check the service name, or write its app record at infra/services/${name}.yaml so Kore attaches it.\n`,
    };
  }
  return {
    code: 0,
    text: `${JSON.stringify(readRows(own), null, 2)}\n`,
  };
}
