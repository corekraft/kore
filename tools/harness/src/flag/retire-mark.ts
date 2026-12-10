import { FlagError } from "./overlay.js";
import { FLAG_MANIFEST } from "./requirements.js";

interface ManifestDocument {
  flags: Record<string, unknown>[];
}

export function withRetiredMark(text: string, flag: string): string {
  const document = JSON.parse(text) as ManifestDocument;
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
