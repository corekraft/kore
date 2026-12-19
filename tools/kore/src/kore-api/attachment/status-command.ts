import type { AttachmentRecord } from "./record.js";
import { statusRows } from "./status.js";

export interface StatusCommandResult {
  code: number;
  text: string;
}

export function serviceStatusCommand(
  name: string,
  records: readonly AttachmentRecord[],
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
    text: `${JSON.stringify(statusRows(own), null, 2)}\n`,
  };
}
