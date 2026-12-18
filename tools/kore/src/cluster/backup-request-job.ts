import type { ApiRequest } from "./backup-freshness-store.js";
import type { BackupRequestObject } from "./backup-request.js";

export async function startBackupRun(
  _request: ApiRequest,
  _item: BackupRequestObject,
): Promise<string> {
  return "";
}
