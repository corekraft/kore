import { FlagError } from "./overlay.js";
import { FLAG_MANIFEST } from "./requirements.js";

interface ManifestDocument {
  flags: Record<string, unknown>[];
}

function isManifestDocument(value: unknown): value is ManifestDocument {
  return (
    typeof value === "object" &&
    value !== null &&
    "flags" in value &&
    Array.isArray(value.flags)
  );
}

export function withRetiredMark(text: string, flag: string): string {
  const document: unknown = JSON.parse(text);
  if (!isManifestDocument(document)) {
    throw new FlagError(
      `${FLAG_MANIFEST} must declare a flags list, so no flag can be marked retired. Fix it, then rerun.`,
    );
  }
  const entry = document.flags.find((candidate) => candidate["name"] === flag);
  if (entry === undefined) {
    throw new FlagError(
      `${FLAG_MANIFEST} does not declare ${flag}, so there is no entry to mark retired. Check the flag name, then rerun.`,
    );
  }
  entry["retired"] = true;
  delete entry["requires"];
  return `${JSON.stringify(document, null, 2)}\n`;
}
