import { serviceHasData } from "./service-data.js";
import type { BackupFacts } from "./types.js";

export interface ServiceFactRecord {
  name: string;
  manifest: unknown;
}

export function backupFacts(
  targetKind: BackupFacts["targetKind"],
  records: readonly ServiceFactRecord[],
): BackupFacts {
  const services: BackupFacts["services"] = {};
  for (const record of records) {
    services[record.name] = { hasData: serviceHasData(record.manifest) };
  }
  return { targetKind, services };
}
