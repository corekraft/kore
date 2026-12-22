import {
  FLAG_MANIFEST,
  LOCAL_ENVIRONMENT,
  type ManifestEntry,
  namedBy,
  namesOf,
  outcomeFields,
  type OutcomeEnvironment,
  parseManifest,
} from "../flag/index.js";
import { outcomeSection } from "../idea/index.js";
import { headOutcomes } from "../judge/index.js";

export type Api = (args: readonly string[]) => Promise<string>;

const MAIN = "main";
const NAME = /"name"\s*:\s*"([^"]+)"/;
const PROOF_LADDER: readonly string[] = [
  LOCAL_ENVIRONMENT,
  "vps",
  "managed-example",
  "nonprod",
  "prod",
];

export interface ProofRule {
  readonly environment: string;
  readonly names: OutcomeEnvironment;
  readonly live: boolean;
}

export type ProofRules =
  | { readonly kind: "rules"; readonly rules: ReadonlyMap<string, ProofRule> }
  | { readonly kind: "refused"; readonly refusals: readonly string[] };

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

function unlistedFlag(name: string, pr: number): string {
  return `flag ${name}, added by expand PR #${pr}, is not listed in ${FLAG_MANIFEST} on main, so no environment can prove it. Put its entry back on main, then rerun \`harness judge expand-proof ${pr}\`.`;
}

function unprovableFlag(name: string, pr: number): string {
  return `flag ${name} applies to none of ${PROOF_LADDER.join(", ")} in ${FLAG_MANIFEST} on main, so no environment can prove it. List the environment it runs in, then rerun \`harness judge expand-proof ${pr}\`.`;
}

function unreadableCatalog(pr: number, error: unknown): string {
  const reason = (
    error instanceof Error ? error.message : String(error)
  ).replace(/\.$/, "");
  return `${FLAG_MANIFEST} on main cannot be read, so the environment that proves each flag it adds is unknown: ${reason}. Fix ${FLAG_MANIFEST} on main, then rerun \`harness judge expand-proof ${pr}\`.`;
}

export async function proofRulesOnMain(
  api: Api,
  repo: string,
  pr: number,
  names: readonly string[],
  local: OutcomeEnvironment,
): Promise<ProofRules> {
  let entries: ManifestEntry[];
  try {
    entries = parseManifest(
      await api([
        "api",
        "-H",
        "Accept: application/vnd.github.raw",
        `repos/${repo}/contents/${FLAG_MANIFEST}?ref=${MAIN}`,
      ]),
    );
  } catch (error) {
    return { kind: "refused", refusals: [unreadableCatalog(pr, error)] };
  }
  const rules = new Map<string, ProofRule>();
  const refusals: string[] = [];
  for (const name of names) {
    const entry = entries.find((candidate) => candidate.name === name);
    if (entry === undefined) {
      refusals.push(unlistedFlag(name, pr));
      continue;
    }
    const environment = PROOF_LADDER.find((candidate) =>
      entry.applies.includes(candidate),
    );
    if (environment === undefined) {
      refusals.push(unprovableFlag(name, pr));
    } else if (environment === LOCAL_ENVIRONMENT) {
      rules.set(name, { environment, names: local, live: false });
    } else {
      rules.set(name, { environment, names: environment, live: true });
    }
  }
  return refusals.length === 0
    ? { kind: "rules", rules }
    : { kind: "refused", refusals };
}

export async function verifiedFlagsOnMain(
  api: Api,
  repo: string,
  environment: OutcomeEnvironment,
  live = false,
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
      namedBy(fields.get("Environment"), namesOf(environment)) &&
      (!live || fields.get("Source") === "live-run")
    ) {
      found.add(flag);
    }
  }
  return found;
}
