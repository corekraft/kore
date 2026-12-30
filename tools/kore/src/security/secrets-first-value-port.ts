import type { FirstValueFactsPort } from "./secrets-first-value-gate.js";
import {
  noCurrentKeyId,
  recordedFirstValueFacts,
} from "./secrets-first-value-records.js";
import {
  noListenerTls,
  withListenerTlsFact,
} from "./secrets-listener-tls-fact.js";
import {
  restoreDrillFilePath,
  restoreDrillFileRecords,
} from "./secrets-restore-drill-file.js";

export function firstValuePortOf(
  readFile: (path: string) => string,
  now: () => number,
): FirstValueFactsPort {
  return withListenerTlsFact(
    recordedFirstValueFacts({
      records: restoreDrillFileRecords(() => readFile(restoreDrillFilePath)),
      currentKey: noCurrentKeyId,
      now: () => new Date(now()),
    }),
    noListenerTls,
  );
}
