import {
  namedBy,
  namesOf,
  outcomeFields,
  type OutcomeEnvironment,
} from "../flag/index.js";
import { outcomeSection } from "../idea/index.js";
import { headOutcomes } from "../judge/index.js";

export type Api = (args: readonly string[]) => Promise<string>;

const MAIN = "main";
const NAME = /"name"\s*:\s*"([^"]+)"/;

function namesOn(lines: readonly string[], sign: "+" | "-"): string[] {
  return lines
    .filter((line) => line.startsWith(sign))
    .flatMap((line) => NAME.exec(line)?.[1] ?? []);
}

export function flagsAdded(patch: string): string[] | undefined {
  if (patch === "") {
    return undefined;
  }
  const lines = patch.split("\n");
  const removed = namesOn(lines, "-");
  return namesOn(lines, "+").filter((name) => !removed.includes(name));
}

export async function verifiedFlagsOnMain(
  api: Api,
  repo: string,
  environment: OutcomeEnvironment,
): Promise<Set<string>> {
  const records = headOutcomes(api, repo, MAIN);
  const found = new Set<string>();
  for (const record of await records.list()) {
    const section = outcomeSection(await records.source(record));
    if (section === undefined) {
      continue;
    }
    const fields = outcomeFields(section);
    const flag = fields.get("Flag");
    if (
      flag !== undefined &&
      fields.get("Kind") === "verification" &&
      fields.get("Result") === "confirmed" &&
      namedBy(fields.get("Environment"), namesOf(environment))
    ) {
      found.add(flag);
    }
  }
  return found;
}
