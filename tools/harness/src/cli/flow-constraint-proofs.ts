// The proofs a flag can be activated on, read from the idea records for the flow constraint: each confirmed verification outcome that names a flag and an environment, dated by the day it was recorded. Read-only; the flow domain takes these as plain values (proof-activation.ts).
import { IdeaRepository, outcomeSection } from "../idea/index.js";
import type { ProofStart } from "../flow/index.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The `- Name: value` fields of an outcome section's field block: the lines after its heading up to the first blank line. */
function fieldsOf(section: string): Map<string, string> {
  const fields = new Map<string, string>();
  const body = section.split("\n").slice(1);
  const start = body.findIndex((line) => line.trim() !== "");
  for (const line of start === -1 ? [] : body.slice(start)) {
    if (line.trim() === "") {
      break;
    }
    const match = /^- ([A-Za-z]+):\s*(.*)$/.exec(line);
    if (match?.[1] !== undefined && !fields.has(match[1])) {
      fields.set(match[1], (match[2] ?? "").trim());
    }
  }
  return fields;
}

/** The confirmed verification outcomes in the idea records, each as the proof for its flag and environment. */
export async function verificationProofs(
  repo: IdeaRepository,
): Promise<ProofStart[]> {
  const proofs: ProofStart[] = [];
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    if (section === undefined) {
      continue;
    }
    const fields = fieldsOf(section);
    const flag = fields.get("Flag");
    const environment = fields.get("Environment");
    const recorded = fields.get("Recorded") ?? "";
    if (
      fields.get("Result") !== "confirmed" ||
      fields.get("Kind") !== "verification" ||
      flag === undefined ||
      environment === undefined ||
      !DAY.test(recorded)
    ) {
      continue;
    }
    proofs.push({
      idea: record.number,
      flag,
      environment,
      at: new Date(`${recorded}T00:00:00Z`),
    });
  }
  return proofs;
}
