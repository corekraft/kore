import type { ChangedFile, TrailLine } from "./diff.js";

const CATALOG = "infra/catalog/flags.yaml";
const NAME = /^\s*"name":\s*"([\w.-]+)",?\s*$/;
const REQUIRES = /^\s*"requires":(.*)$/;
const OPENS = /^\s*\[/;
const QUOTED = /"[\w.-]+"/g;
const PUNCTUATION = /^[\s,[\]]*$/;

interface Span {
  owner: string | undefined;
  added: boolean;
  opened: boolean;
}

interface Scan {
  owners: string[];
  name: string | undefined;
  span: Span | undefined;
}

const bare = (text: string) => text.replace(QUOTED, "");

function closeSpan(scan: Scan, span: Span): boolean {
  scan.span = undefined;
  if (!span.added) {
    return true;
  }
  if (span.owner === undefined) {
    return false;
  }
  scan.owners.push(span.owner);
  return true;
}

function insideSpan(
  scan: Scan,
  span: Span,
  body: string,
  added: boolean,
): boolean {
  span.added ||= added;
  if (!span.opened) {
    if (!OPENS.test(body)) {
      return false;
    }
    span.opened = true;
  }
  const text = bare(body);
  if (!PUNCTUATION.test(text)) {
    return false;
  }
  return text.includes("]") ? closeSpan(scan, span) : true;
}

function outsideSpan(scan: Scan, text: string, added: boolean): boolean {
  const named = NAME.exec(text);
  if (named !== null) {
    scan.name = named[1];
    return !added;
  }
  const requires = REQUIRES.exec(text);
  if (requires === null) {
    return !added;
  }
  const span: Span = { owner: scan.name, added, opened: false };
  scan.span = span;
  const body = requires[1] ?? "";
  return body.trim() === "" || insideSpan(scan, span, body, added);
}

function feed(scan: Scan, text: string, added: boolean): boolean {
  return scan.span === undefined
    ? outsideSpan(scan, text, added)
    : insideSpan(scan, scan.span, text, added);
}

function ownersOf(trail: readonly TrailLine[]): string[] | undefined {
  const scan: Scan = { owners: [], name: undefined, span: undefined };
  let addedSeen = false;
  for (const line of trail) {
    if (line.start) {
      if (scan.span !== undefined) {
        return undefined;
      }
      scan.name = undefined;
    }
    if (line.kind === "removed") {
      continue;
    }
    const added = line.kind === "added";
    addedSeen ||= added;
    if (!feed(scan, line.text, added)) {
      return undefined;
    }
  }
  return scan.span === undefined && addedSeen ? scan.owners : undefined;
}

export function prereqSplit(files: readonly ChangedFile[]): {
  kept: ChangedFile[];
  owners: string[];
} {
  const owners: string[] = [];
  const kept = files.map((file) => {
    if (
      file.path !== CATALOG ||
      file.previousPath !== CATALOG ||
      file.deleted
    ) {
      return file;
    }
    const found = ownersOf(file.trail);
    if (found === undefined) {
      return file;
    }
    owners.push(...found);
    return { ...file, added: [], addedLines: [] };
  });
  return { kept, owners: [...new Set(owners)] };
}
