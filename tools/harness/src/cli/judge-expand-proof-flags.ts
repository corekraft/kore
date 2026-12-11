import { FLAG_MANIFEST } from "../flag/index.js";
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

export async function flagRefusals(
  api: Api,
  repo: string,
  pr: number,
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
  const verified = await verifiedFlagsOnMain(api, repo);
  const names = added.filter((name) => !verified.has(name));
  return names.length === 0
    ? { kind: "passed" }
    : { kind: "unverified", names };
}
