import {
  FLAG_MANIFEST,
  LOCAL_ENVIRONMENT,
  type OutcomeEnvironment,
} from "../flag/index.js";
import {
  flagsAdded,
  type ProofRule,
  proofRulesOnMain,
  verifiedFlagsOnMain,
} from "./judge-expand-proof-outcomes.js";

export type Api = (args: readonly string[]) => Promise<string>;

export interface UnverifiedFlag {
  readonly name: string;
  readonly environment: string;
}

export type FlagCheck =
  | { readonly kind: "passed" }
  | { readonly kind: "unreadable-files" }
  | { readonly kind: "unreadable-patch"; readonly refusal: string }
  | {
      readonly kind: "unreadable-catalog";
      readonly refusals: readonly string[];
    }
  | { readonly kind: "unverified"; readonly flags: readonly UnverifiedFlag[] };

type CatalogRow = readonly [file: string, patch: string | null];

const CATALOG_JQ = `.[] | select(.filename == "${FLAG_MANIFEST}") | [.filename, .patch] | @json`;

function isCatalogRow(value: unknown): value is CatalogRow {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "string" &&
    (typeof value[1] === "string" || value[1] === null)
  );
}

function catalogRowOf(text: string): CatalogRow | "unreadable" | undefined {
  const line = text.split("\n").find((candidate) => candidate !== "");
  if (line === undefined) {
    return undefined;
  }
  let row: unknown;
  try {
    row = JSON.parse(line);
  } catch {
    return "unreadable";
  }
  return isCatalogRow(row) ? row : "unreadable";
}

function unreadablePatch(pr: number): string {
  return `GitHub gave no readable patch for ${FLAG_MANIFEST}, so the flags it adds cannot be read. GitHub omits the patch of a large diff, and a rerun gets the same omission, so this command cannot prove expand PR ${pr}. Send its contract back as missing proof with \`harness judge send-back <contract-pr> --reason "<why>" --category missing-proof\`, and name expand PR ${pr} to the lead.`;
}

function unreadableOutput(pr: number): string {
  return `gh returned unreadable output for the changed files of expand PR #${pr}. Check \`gh auth status\`, then rerun \`harness judge expand-proof ${pr}\`.`;
}

function unverifiedFlag(
  { name, environment }: UnverifiedFlag,
  pr: number,
): string {
  const lock =
    environment === LOCAL_ENVIRONMENT
      ? ""
      : " --lock release --charts <the lock's charts>";
  return `flag ${name}, added to ${FLAG_MANIFEST} by expand PR #${pr}, has no confirmed ${environment} verification outcome on main. Record one with \`harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag ${name} --environment ${environment} --evidence <run> --summary <text> --path <flagged path>${lock}\`, merge it to main, then rerun \`harness judge expand-proof ${pr}\`.`;
}

export function refusalsOf(pr: number, check: FlagCheck): string[] {
  if (check.kind === "unreadable-files") {
    return [unreadableOutput(pr)];
  }
  if (check.kind === "unreadable-patch") {
    return [check.refusal];
  }
  if (check.kind === "unreadable-catalog") {
    return [...check.refusals];
  }
  if (check.kind === "unverified") {
    return check.flags.map((flag) => unverifiedFlag(flag, pr));
  }
  return [];
}

async function verifiedByEnvironment(
  api: Api,
  repo: string,
  rules: ReadonlyMap<string, ProofRule>,
): Promise<Map<string, Set<string>>> {
  const verified = new Map<string, Set<string>>();
  for (const rule of rules.values()) {
    if (!verified.has(rule.environment)) {
      verified.set(
        rule.environment,
        await verifiedFlagsOnMain(api, repo, rule.names, rule.live),
      );
    }
  }
  return verified;
}

export async function flagRefusals(
  api: Api,
  repo: string,
  pr: number,
  environment: OutcomeEnvironment,
): Promise<FlagCheck> {
  const row = catalogRowOf(
    await api([
      "api",
      "--paginate",
      `repos/${repo}/pulls/${pr}/files`,
      "--jq",
      CATALOG_JQ,
    ]),
  );
  if (row === "unreadable") {
    return { kind: "unreadable-files" };
  }
  if (row === undefined) {
    return { kind: "passed" };
  }
  const added = row[1] === null ? undefined : flagsAdded(row[1]);
  if (added === undefined) {
    return { kind: "unreadable-patch", refusal: unreadablePatch(pr) };
  }
  if (added.length === 0) {
    return { kind: "passed" };
  }
  const proof = await proofRulesOnMain(api, repo, pr, added, environment);
  if (proof.kind === "refused") {
    return { kind: "unreadable-catalog", refusals: proof.refusals };
  }
  const verified = await verifiedByEnvironment(api, repo, proof.rules);
  const flags = [...proof.rules]
    .filter(([name, rule]) => !verified.get(rule.environment)?.has(name))
    .map(([name, rule]) => ({ name, environment: rule.environment }));
  return flags.length === 0
    ? { kind: "passed" }
    : { kind: "unverified", flags };
}
