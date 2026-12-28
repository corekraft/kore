import { readFile } from "node:fs/promises";

const ACTIVATION_RECORDS = "infra/activations.yaml";
const LOCAL = "local";
const MEASUREMENT = "measurement";
const PROGRESS = "`harness flag progress --environment local`";

type Records = { activations: unknown[] } | { problem: string } | undefined;

function errorCode(cause: unknown): unknown {
  return typeof cause === "object" && cause !== null
    ? (cause as { code?: unknown }).code
    : undefined;
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

async function readRecords(root: string): Promise<Records> {
  let text: string;
  try {
    text = await readFile(`${root}/${ACTIVATION_RECORDS}`, "utf8");
  } catch (cause) {
    if (errorCode(cause) === "ENOENT") {
      return undefined;
    }
    return { problem: `cannot be read: ${errorText(cause)}` };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { problem: "is not JSON-compatible YAML" };
  }
  const list =
    typeof value === "object" && value !== null
      ? (value as { activations?: unknown }).activations
      : undefined;
  return Array.isArray(list)
    ? { activations: list }
    : { problem: "must hold an `activations` list" };
}

function measuredInLocal(
  activations: readonly unknown[],
  features: Readonly<Record<string, boolean>>,
): string[] {
  const lastProof = new Map<string, unknown>();
  for (const entry of activations) {
    const fields = (
      typeof entry === "object" && entry !== null ? entry : {}
    ) as Record<string, unknown>;
    const { flag, environment, proof } = fields;
    if (environment === LOCAL && typeof flag === "string") {
      lastProof.set(flag, proof);
    }
  }
  return [...lastProof]
    .filter(([flag, proof]) => proof === MEASUREMENT && features[flag] === true)
    .map(([flag]) => flag)
    .sort();
}

export async function measuredFlagsNote(
  root: string,
  features: Readonly<Record<string, boolean>> = {},
): Promise<string | undefined> {
  const records = await readRecords(root);
  if (records === undefined) {
    return undefined;
  }
  if ("problem" in records) {
    return `${ACTIVATION_RECORDS} ${records.problem}, so the flags on in local under the measurement proof are not listed. Fix the file, then rerun \`kore local up\`.\n`;
  }
  const names = measuredInLocal(records.activations, features);
  if (names.length === 0) {
    return undefined;
  }
  return `Flags on in local under the measurement proof: ${names.join(", ")}. Run ${PROGRESS} to see each feature flag and environment flag and its proof. The proof of a harness flag is in ${ACTIVATION_RECORDS}.\n`;
}
