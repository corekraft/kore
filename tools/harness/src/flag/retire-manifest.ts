import { FLAG_MANIFEST } from "./requirements.js";
import { FlagError } from "./overlay.js";
import { removeMember } from "./retire-remove.js";

type Span = [number, number];

function entrySpans(text: string): Span[] {
  const stack: { open: string; start: number }[] = [];
  const spans: Span[] = [];
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (inString) {
      if (c === "\\") {
        i++;
      } else if (c === '"') {
        inString = false;
      }
    } else if (c === '"') {
      inString = true;
    } else if (c === "{" || c === "[") {
      stack.push({ open: c, start: i });
    } else if (c === "}" || c === "]") {
      const top = stack.pop();
      if (top?.open === "{" && stack.length === 2 && stack[1]?.open === "[") {
        spans.push([top.start, i + 1]);
      }
    }
  }
  return spans;
}

function nameOf(entry: string): unknown {
  try {
    return (JSON.parse(entry) as { name?: unknown }).name;
  } catch {
    return undefined;
  }
}

export function withoutManifestEntry(text: string, flag: string): string {
  for (const [start, end] of entrySpans(text)) {
    if (nameOf(text.slice(start, end)) !== flag) {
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
