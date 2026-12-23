export const DEFAULT_UPLOAD_LIMIT_BYTES = 9_000_000_000;
export const DEFAULT_LEDGER_RESERVE_BYTES = 500_000_000;

export interface UploadCheck {
  listedBytes: number;
  dumpBytes: number;
  limitBytes?: number;
  reserveBytes?: number;
}

export type UploadDecision =
  { allowed: true } | { allowed: false; message: string };

export function checkUpload(check: UploadCheck): UploadDecision {
  const limit = check.limitBytes ?? DEFAULT_UPLOAD_LIMIT_BYTES;
  const reserve = check.reserveBytes ?? DEFAULT_LEDGER_RESERVE_BYTES;
  const total = check.listedBytes + check.dumpBytes + reserve;
  if (total <= limit) {
    return { allowed: true };
  }
  return {
    allowed: false,
    message: `the backup buckets of the account hold ${check.listedBytes} bytes; this dump of ${check.dumpBytes} bytes and the stage-ledger reserve of ${reserve} bytes make ${total} bytes, over the limit of ${limit} bytes, so the upload is refused; only objects past the 13-day bucket lock can be removed; a limit above the free 10 GB costs money, so ask the owner before raising it`,
  };
}
