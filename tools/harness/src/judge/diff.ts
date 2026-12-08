import { JudgeError } from "./errors.js";

const GIT_PREFIX = "diff --git ";
const QUOTED_PIECE = /\\([0-3][0-7]{2})|\\(.)|([^\\]+)/gs;
const ESCAPES = new Map<string, number>([
  ["a", 7],
  ["b", 8],
  ["t", 9],
  ["n", 10],
  ["v", 11],
  ["f", 12],
  ["r", 13],
  ['"', 34],
  ["\\", 92],
]);

function unreadable(line: string): JudgeError {
  return new JudgeError(
    `Cannot read the diff header on this line, so the file it changes is unknown: ${line}. Rename the file so git writes a plain header, or extend the header reader in tools/harness/src/judge/diff.ts to read this form.`,
  );
}

const UTF8 = new TextDecoder("utf-8", { fatal: true });

function unquote(quoted: string, line: string): string {
  const bytes: Buffer[] = [];
  for (const [, octal, escape, literal] of quoted.matchAll(QUOTED_PIECE)) {
    if (octal !== undefined) {
      bytes.push(Buffer.from([Number.parseInt(octal, 8)]));
    } else if (escape !== undefined) {
      const code = ESCAPES.get(escape);
      if (code === undefined) {
        throw unreadable(line);
      }
      bytes.push(Buffer.from([code]));
    } else {
      bytes.push(Buffer.from(literal ?? "", "utf8"));
    }
  }
  try {
    return UTF8.decode(Buffer.concat(bytes));
  } catch (error) {
    if (error instanceof TypeError) {
      throw unreadable(line);
    }
    throw error;
  }
}

interface HeaderPaths {
  path: string;
  previousPath: string;
}

function bareSplit(rest: string, line: string): HeaderPaths {
  if (!rest.startsWith("a/")) {
    throw unreadable(line);
  }
  const splits: { a: string; b: string }[] = [];
  for (
    let at = rest.indexOf(" b/");
    at !== -1;
    at = rest.indexOf(" b/", at + 1)
  ) {
    splits.push({ a: rest.slice(2, at), b: rest.slice(at + 3) });
  }
  const [only] = splits;
  if (only === undefined || splits.length !== 1) {
    throw unreadable(line);
  }
  return { path: only.b, previousPath: only.a };
}

function oldPath(token: string, line: string): string {
  if (token.startsWith('"')) {
    return unquote(token.slice(1, -1), line).slice(2);
  }
  return token.slice(2);
}

function pathOf(line: string): HeaderPaths {
  if (!line.startsWith(GIT_PREFIX)) {
    throw unreadable(line);
  }
  const rest = line.slice(GIT_PREFIX.length);
  const quotedNew =
    /^("a\/(?:[^"\\]|\\.)*"|a\/.+?) "b\/((?:[^"\\]|\\.)*)"$/.exec(rest);
  if (quotedNew !== null) {
    return {
      path: unquote(quotedNew[2] ?? "", line),
      previousPath: oldPath(quotedNew[1] ?? "", line),
    };
  }
  const quotedOld = /^"(a\/(?:[^"\\]|\\.)*)" b\/(.+)$/.exec(rest);
  if (quotedOld !== null) {
    return {
      path: quotedOld[2] ?? "",
      previousPath: unquote(quotedOld[1] ?? "", line).slice(2),
    };
  }
  return bareSplit(rest, line);
}

export interface TrailLine {
  kind: "added" | "removed" | "context";
  text: string;
  start: boolean;
}

export type ChangeStatus = "added" | "copied" | "renamed" | "modified";

const CHANGE_HEADERS: readonly (readonly [string, ChangeStatus])[] = [
  ["new file mode ", "added"],
  ["copy to ", "copied"],
  ["rename to ", "renamed"],
];

function changeOf(line: string): ChangeStatus | undefined {
  return CHANGE_HEADERS.find(([prefix]) => line.startsWith(prefix))?.[1];
}

export interface ChangedFile {
  path: string;
  previousPath: string;
  status: ChangeStatus;
  deleted: boolean;
  added: string[];
  addedLines: { line: number; text: string }[];
  removed: number;
  netRemoved: number;
  after: { added: boolean; text: string }[];
  trail: TrailLine[];
  sides?: { before: string | undefined; after: string | undefined };
}

function hunkStart(header: string): number {
  const start = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(header)?.[1];
  if (start === undefined) {
    throw unreadable(header);
  }
  return Number(start);
}

class Hunk {
  private added = 0;
  private removed = 0;
  private starting = false;
  private line = 0;

  begin(newStart: number): void {
    this.starting = true;
    this.line = newStart;
  }

  plus(file: ChangedFile, text: string): void {
    this.added += 1;
    file.added.push(text);
    file.addedLines.push({ line: this.line, text });
    this.line += 1;
    file.after.push({ added: true, text });
    this.record(file, "added", text);
  }

  minus(file: ChangedFile, text: string): void {
    this.removed += 1;
    file.removed += 1;
    this.record(file, "removed", text);
  }

  context(file: ChangedFile, text: string): void {
    this.line += 1;
    file.after.push({ added: false, text });
    this.record(file, "context", text);
  }

  end(file: ChangedFile | undefined): void {
    if (file !== undefined) {
      file.netRemoved += Math.max(0, this.removed - this.added);
    }
    this.added = 0;
    this.removed = 0;
    this.starting = false;
  }

  private record(file: ChangedFile, kind: TrailLine["kind"], text: string) {
    file.trail.push({ kind, text, start: this.starting });
    this.starting = false;
  }
}

export function parseDiff(text: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  let current: ChangedFile | undefined;
  let inHunk = false;
  const hunk = new Hunk();
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --")) {
      hunk.end(current);
      const { path, previousPath } = pathOf(line);
      current = {
        path,
        previousPath,
        status: "modified",
        deleted: false,
        added: [],
        addedLines: [],
        removed: 0,
        netRemoved: 0,
        after: [],
        trail: [],
      };
      files.push(current);
      inHunk = false;
    } else if (current === undefined) {
      continue;
    } else if (line.startsWith("@@")) {
      hunk.end(current);
      inHunk = true;
      hunk.begin(hunkStart(line));
    } else if (!inHunk) {
      current.deleted ||= line.startsWith("deleted file mode");
      current.status = changeOf(line) ?? current.status;
    } else if (inHunk && line.startsWith("+")) {
      hunk.plus(current, line.slice(1));
    } else if (inHunk && line.startsWith("-")) {
      hunk.minus(current, line.slice(1));
    } else if (inHunk && line.startsWith(" ")) {
      hunk.context(current, line.slice(1));
    }
  }
  hunk.end(current);
  return files;
}
