import { IdeaRepository, outcomeSection } from "../idea/index.js";
import { countedSource, lines, lockJudge, type Proof } from "./proof.js";
import type { ReleaseLock } from "./release-lock.js";

export interface DatedProof extends Proof {
  flag: string;
  environment: string;
  at: Date;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function datedProofs(
  repo: IdeaRepository,
  release: ReleaseLock | undefined,
  production: (environment: string) => boolean,
): Promise<DatedProof[]> {
  const judge = lockJudge(release);
  const found: DatedProof[] = [];
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    const fields =
      section === undefined ? new Map<string, string>() : lines(section);
    const flag = fields.get("Flag") ?? "";
    const environment = fields.get("Environment") ?? "";
    const recorded = fields.get("Recorded") ?? "";
    if (
      flag === "" ||
      environment === "" ||
      !DAY.test(recorded) ||
      fields.get("Result") !== "confirmed" ||
      fields.get("Kind") !== "verification"
    ) {
      continue;
    }
    const source = countedSource(
      record.path,
      fields,
      judge,
      production(environment),
    );
    if (source !== undefined) {
      found.push({
        idea: record.number,
        path: record.path,
        source,
        flag,
        environment,
        at: new Date(`${recorded}T00:00:00Z`),
      });
    }
  }
  return found;
}
