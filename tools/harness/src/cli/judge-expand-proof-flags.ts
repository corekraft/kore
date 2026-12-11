import { FLAG_MANIFEST } from "../flag/index.js";
import { JudgeError } from "../judge/index.js";
import {
  flagsAdded,
  verifiedFlagsOnMain,
} from "./judge-expand-proof-outcomes.js";

export type Api = (args: readonly string[]) => Promise<string>;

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

function catalogRowOf(text: string, pr: number): CatalogRow | undefined {
  const line = text.split("\n").find((candidate) => candidate !== "");
  if (line === undefined) {
    return undefined;
  }
  let row: unknown;
  try {
    row = JSON.parse(line);
  } catch {
    throw unreadableFiles(pr);
  }
  if (!isCatalogRow(row)) {
    throw unreadableFiles(pr);
  }
  return row;
}

function unreadableFiles(pr: number): JudgeError {
  return new JudgeError(
    `gh returned unreadable output for the changed files of the expand PR. Check \`gh auth status\`, then rerun \`harness judge expand-proof ${pr}\`.`,
  );
}

function unreadablePatch(pr: number): string {
  return `GitHub gave no readable patch for ${FLAG_MANIFEST}, so the flags it adds cannot be read. GitHub omits the patch of a large diff, and a rerun gets the same omission, so this command cannot prove expand PR ${pr}. Send its contract back as missing proof with \`harness judge send-back <contract-pr> --reason "<why>" --category missing-proof\`, and name expand PR ${pr} to the lead.`;
}

function unverified(name: string, pr: number): string {
  return `flag ${name}, added to ${FLAG_MANIFEST} by the expand PR, has no confirmed local verification outcome on main. Record one with \`harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag ${name} --environment local --evidence <run> --summary <text> --path <flagged path>\`, merge it to main, then rerun \`harness judge expand-proof ${pr}\`.`;
}

export async function flagRefusals(
  api: Api,
  repo: string,
  pr: number,
): Promise<string[]> {
  const row = catalogRowOf(
    await api([
      "api",
      "--paginate",
      `repos/${repo}/pulls/${pr}/files`,
      "--jq",
      CATALOG_JQ,
    ]),
    pr,
  );
  if (row === undefined) {
    return [];
  }
  const added = row[1] === null ? undefined : flagsAdded(row[1]);
  if (added === undefined) {
    return [unreadablePatch(pr)];
  }
  if (added.length === 0) {
    return [];
  }
  const verified = await verifiedFlagsOnMain(api, repo);
  return added
    .filter((name) => !verified.has(name))
    .map((name) => unverified(name, pr));
}
