import type { FirstValueFactsPort } from "./secrets-first-value-gate.js";

export { noDrillValueHash } from "./secrets-drill-value-hash.js";
import {
  recordedFirstValueFacts,
  type CurrentKeyIdPort,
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
  currentKey: CurrentKeyIdPort,
): FirstValueFactsPort {
  return withListenerTlsFact(
    recordedFirstValueFacts({
      records: restoreDrillFileRecords(() => readFile(restoreDrillFilePath)),
      currentKey,
      now: () => new Date(now()),
    }),
    noListenerTls,
  );
}
