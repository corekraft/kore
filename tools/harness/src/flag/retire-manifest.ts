import { FLAG_MANIFEST } from "./requirements.js";
import { FlagError } from "./overlay.js";
import { entryName, entrySpans } from "./manifest-entries.js";
import { removeMember } from "./retire-remove.js";

export function withoutManifestEntry(text: string, flag: string): string {
  for (const [start, end] of entrySpans(text)) {
    if (entryName(text.slice(start, end)) !== flag) {
      continue;
    }
    const next = removeMember(text, start, end);
    try {
      JSON.parse(next);
    } catch {
      throw new FlagError(
        `Removing ${flag} would leave ${FLAG_MANIFEST} unreadable, so it is unchanged. Remove the entry by hand, then rerun.`,
      );
    }
    return next;
  }
  throw new FlagError(
    `${FLAG_MANIFEST} does not declare ${flag}, so there is no entry to retire. Check the flag name, then rerun.`,
  );
}
