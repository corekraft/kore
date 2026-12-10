import { FlagError } from "./overlay.js";
import { FLAG_MANIFEST } from "./requirements.js";
import {
  type EntryMember,
  entryMembers,
  entryName,
  entrySpans,
} from "./manifest-entries.js";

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
  const span = entrySpans(text).find(
    ([start, end]) => entryName(text.slice(start, end)) === flag,
  );
  if (span === undefined) {
    throw new FlagError(
      `${FLAG_MANIFEST} does not declare ${flag}, so there is no entry to mark retired. Check the flag name, then rerun.`,
    );
  }
  const [start, end] = span;
  return replaceRange(
    text,
    start,
    end,
    markedEntry(text.slice(start, end), flag),
  );
}

function markedEntry(entry: string, flag: string): string {
  const kept = withoutMember(entry, "requires");
  const members = entryMembers(kept);
  const retired = members.find((member) => member.name === "retired");
  if (retired !== undefined) {
    return replaceRange(kept, retired.valueStart, retired.valueEnd, "true");
  }
  const last = members.at(-1);
  if (last === undefined) {
    throw new FlagError(
      `The entry for ${flag} has no members, so it cannot be marked retired. Check ${FLAG_MANIFEST}, then rerun.`,
    );
  }
  return withRetiredMember(kept, last);
}

function withoutMember(entry: string, name: string): string {
  const members = entryMembers(entry);
  const member = members.find((candidate) => candidate.name === name);
  if (member === undefined) {
    return entry;
  }
  const previous = members[members.indexOf(member) - 1];
  if (previous !== undefined) {
    return replaceRange(entry, previous.valueEnd, member.valueEnd, "");
  }
  const next = members[members.indexOf(member) + 1];
  return replaceRange(
    entry,
    member.keyStart,
    next?.keyStart ?? member.valueEnd,
    "",
  );
}

function withRetiredMember(entry: string, last: EntryMember): string {
  const lineStart = entry.lastIndexOf("\n", last.keyStart);
  const separator =
    lineStart === -1 ? " " : `\n${entry.slice(lineStart + 1, last.keyStart)}`;
  return replaceRange(
    entry,
    last.valueEnd,
    last.valueEnd,
    `,${separator}"retired": true`,
  );
}

function replaceRange(
  text: string,
  start: number,
  end: number,
  replacement: string,
): string {
  return `${text.slice(0, start)}${replacement}${text.slice(end)}`;
}
