import type { FileSystem } from "../runtime/index.js";
import { FlagError } from "./overlay.js";
import { FLAG_MANIFEST } from "./requirements.js";

export type FlagKind = "feature" | "environment" | "harness" | "staged";

export type FlagSource = "file" | "service";

export interface ManifestEntry {
  name: string;
  kind: FlagKind;
  applies: string[];
  requires: string[];
  pending: boolean;
  notApplicable: string[];
  source?: FlagSource;
  retired?: boolean;
  reason?: string;
}

const KINDS: readonly string[] = [
  "feature",
  "environment",
  "harness",
  "staged",
];

function sourceOf(name: string, raw: unknown): FlagSource {
  if (raw === undefined) {
    return "file";
  }
  if (raw === "file" || raw === "service") {
    return raw;
  }
  throw new FlagError(
    `${FLAG_MANIFEST} source of ${name} must be file or service. Fix it, then rerun.`,
  );
}

function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function entryOf(raw: unknown): ManifestEntry {
  const entry = (typeof raw === "object" && raw !== null ? raw : {}) as Record<
    string,
    unknown
  >;
  const { name, kind, applies } = entry;
  if (
    typeof name !== "string" ||
    typeof kind !== "string" ||
    !KINDS.includes(kind) ||
    !isStringList(applies)
  ) {
    throw new FlagError(
      `${FLAG_MANIFEST} has an entry that does not name a flag, declare a kind of feature, environment or harness, and list the environments it applies to. Fix it, then rerun.`,
    );
  }
  if (entry["requires"] !== undefined && !isStringList(entry["requires"])) {
    throw new FlagError(
      `${FLAG_MANIFEST} requires of ${name} must be a list of flag names. Fix it, then rerun.`,
    );
  }
  return {
    name,
    kind: kind as FlagKind,
    applies,
    requires: (entry["requires"] as string[] | undefined) ?? [],
    pending: entry["pending"] === true,
    notApplicable: (entry["notApplicable"] as string[] | undefined) ?? [],
    source: sourceOf(name, entry["source"]),
    ...(entry["retired"] === true ? { retired: true } : {}),
    ...(typeof entry["reason"] === "string" ? { reason: entry["reason"] } : {}),
  };
}

export function parseManifest(text: string): ManifestEntry[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new FlagError(
      `${FLAG_MANIFEST} is not JSON-compatible YAML, so the progress report cannot read it. Fix the syntax, then rerun.`,
    );
  }
  const flags =
    typeof value === "object" && value !== null
      ? (value as { flags?: unknown }).flags
      : undefined;
  if (!Array.isArray(flags)) {
    throw new FlagError(
      `${FLAG_MANIFEST} must declare a flags list. Fix it, then rerun.`,
    );
  }
  return flags.map(entryOf);
}

export async function readManifestText(
  fs: FileSystem,
  root: string,
): Promise<string> {
  return fs.readFile(`${root}/${FLAG_MANIFEST}`).catch((cause: unknown) => {
    throw new FlagError(
      `Cannot read ${FLAG_MANIFEST} (${cause instanceof Error ? cause.message : String(cause)}); the progress report reads the flag entries there. Restore the manifest, then rerun.`,
    );
  });
}

export async function readManifest(
  fs: FileSystem,
  root: string,
): Promise<ManifestEntry[]> {
  return parseManifest(await readManifestText(fs, root));
}
