import { FLAG_MANIFEST, type OutcomeEnvironment } from "../flag/index.js";
import {
  flagsAdded,
  verifiedFlagsOnMain,
} from "./judge-expand-proof-outcomes.js";

export type Api = (args: readonly string[]) => Promise<string>;

export type FlagCheck =
  | { readonly kind: "passed" }
  | { readonly kind: "unreadable-files" }
  | { readonly kind: "unreadable-patch"; readonly refusal: string }
  | { readonly kind: "unverified"; readonly names: readonly string[] };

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

function unverifiedFlag(name: string, pr: number): string {
  return `flag ${name}, added to ${FLAG_MANIFEST} by expand PR #${pr}, has no confirmed local verification outcome on main. Record one with \`harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag ${name} --environment local --evidence <run> --summary <text> --path <flagged path>\`, merge it to main, then rerun \`harness judge expand-proof ${pr}\`.`;
}

export function refusalsOf(pr: number, check: FlagCheck): string[] {
  if (check.kind === "unreadable-files") {
    return [unreadableOutput(pr)];
  }
  if (check.kind === "unreadable-patch") {
    return [check.refusal];
  }
  if (check.kind === "unverified") {
    return check.names.map((name) => unverifiedFlag(name, pr));
  }
  return [];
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
  const verified = await verifiedFlagsOnMain(api, repo, environment);
  const names = added.filter((name) => !verified.has(name));
  return names.length === 0
    ? { kind: "passed" }
    : { kind: "unverified", names };
}
