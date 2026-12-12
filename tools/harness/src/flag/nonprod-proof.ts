import { outcomeSection } from "../idea/index.js";
import { NONPROD_ENVIRONMENTS } from "./clearance.js";
import type { OutcomeRecords } from "./outcome-records.js";
import {
  confirmedVerification,
  lines,
  type ActivationProof,
  type Judge,
  type Proof,
} from "./proof.js";

export async function nonprodProof(
  repo: OutcomeRecords,
  flag: string,
  judge: Judge,
  accepted: () => Promise<boolean>,
): Promise<ActivationProof> {
  const refused: string[] = [];
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    if (section === undefined) {
      continue;
    }
    const fields = lines(section);
    if (
      fields.get("Source") !== "live-run" ||
      !confirmedVerification(fields, flag, NONPROD_ENVIRONMENTS)
    ) {
      continue;
    }
    const reason = judge(record.path, fields);
    if (reason !== undefined) {
      refused.push(reason);
      continue;
    }
    const proof: Proof | undefined = (await accepted())
      ? { idea: record.number, path: record.path, source: "nonprod-clearance" }
      : undefined;
    return { proof, refused };
  }
  return { proof: undefined, refused };
}
