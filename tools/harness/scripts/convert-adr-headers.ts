// ADR: 0193
// Rewrites every code header that links an ADR by path, `Docs: docs/decisions/NNNN-slug.md`,
// to the bare form `ADR: NNNN`, which kb-check resolves by number in either decision folder.
// Only header lines that link an ADR change; Docs: and Plan: headers that name no ADR keep
// their paths. The rewrite is a pure function from a tree to the files it writes, so a second
// run finds nothing to change. Run it from the repository root, then commit its output. An
// optional directory converts one batch of the tree, so a PR stays under the diff file limit:
//   node tools/harness/scripts/convert-adr-headers.ts [directory]

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface TreeFile {
  path: string;
  text: string;
}

export interface FileWrite {
  path: string;
  text: string;
}

/** A header whose ADR link this script cannot convert; the message names the file and line. */
export class AdrHeaderShapeError extends Error {}

// A marker line: a comment prefix, then one of the labels kb-check reads, then the value.
const MARKER_LINE = /^(\s*(?:\/\/|#|\*|--|<!--)\s*)(Docs|Plan|ADR):\s+(.*)$/;
// A Docs: or Plan: label that sits after prose on a comment line and links an ADR.
const MID_LINE =
  /^(\s*(?:\/\/|#|\*|--|<!--)\s*)(.*?\S)\s+(Docs|Plan):\s+(docs\/decisions\/.*)$/;
// A comment line that continues a header with an ADR path, optionally after and/or.
const CONTINUATION =
  /^(\s*(?:\/\/|#|\*|--|<!--)\s*)(?:(?:and|or)\s+)?(docs\/decisions\/.*)$/;
// An ADR file in the decisions folder: its number is its four leading digits.
const ADR_PATH =
  /docs\/decisions\/(\d{4})-[a-z0-9._-]*[a-z0-9]\.md(?![A-Za-z0-9._-])(?:#([A-Za-z0-9_-]+))?/g;
// A path to a repository file, such as a plan or an ops page, kept under its own label.
const REPOSITORY_PATH = /^[\w.-]+\/\S/;

interface AdrEntry {
  kind: "adr";
  number: string;
  anchor: string | undefined;
  note: string | undefined;
}

interface TextEntry {
  kind: "text";
  label: string;
  text: string;
}

type Entry = AdrEntry | TextEntry;

/** Strips the separators and connectors a list leaves at either end of a piece of text. */
function cleaned(piece: string): string {
  let text = piece.trim();
  for (;;) {
    const next = text
      .replace(/^(?:[,;]|\band\b|\bor\b)\s*/, "")
      .replace(/\s*(?:[,;]|\band\b|\bor\b)$/, "");
    if (next === text) {
      return text;
    }
    text = next;
  }
}

/** Adds the text between two ADR links: a note joins the ADR before it, a repository path gets its own line. */
function addText(
  entries: Entry[],
  piece: string,
  label: string,
  where: string,
): void {
  const text = cleaned(piece);
  if (text === "") {
    return;
  }
  if (text.startsWith("(")) {
    const previous = entries.at(-1);
    if (previous?.kind !== "adr") {
      throw shapeError(where);
    }
    previous.note = text;
    return;
  }
  if (!REPOSITORY_PATH.test(text)) {
    throw shapeError(where);
  }
  entries.push({ kind: "text", label, text });
}

/** The entries of a header's value, or null when it links no ADR by path. */
function entriesOf(
  value: string,
  label: string,
  where: string,
): Entry[] | null {
  const entries: Entry[] = [];
  let last = 0;
  for (const match of value.matchAll(ADR_PATH)) {
    const start = match.index ?? 0;
    addText(entries, value.slice(last, start), label, where);
    entries.push({
      kind: "adr",
      number: match[1] ?? "",
      anchor: match[2],
      note: undefined,
    });
    last = start + match[0].length;
  }
  if (entries.length === 0) {
    return null;
  }
  addText(entries, value.slice(last), label, where);
  return entries;
}

/** The lines that replace one header line, each with the comment prefix and line ending it had. */
function render(entries: Entry[], prefix: string, eol: string): string[] {
  return entries.map((entry) =>
    entry.kind === "adr"
      ? `${prefix}ADR: ${entry.number}${entry.anchor ? `#${entry.anchor}` : ""}${entry.note ? ` ${entry.note}` : ""}${eol}`
      : `${prefix}${entry.label}: ${entry.text}${eol}`,
  );
}

function shapeError(where: string): AdrHeaderShapeError {
  return new AdrHeaderShapeError(
    `${where}: cannot convert the ADR link in this header; keep each ADR link on its own line, with only a note or a plan path beside it`,
  );
}

/** One line's replacement lines, and whether the line is a header line that a following continuation may extend. */
interface LineResult {
  lines: string[];
  header: boolean;
}

/** A Docs: link after prose on a comment line: the prose stays on its line, the link moves to its own. */
function convertAfterProse(
  raw: string,
  line: string,
  eol: string,
  where: string,
): LineResult | null {
  const mid = MID_LINE.exec(line);
  if (!mid) {
    return null;
  }
  const [, prefix = "", head = "", label = "", value = ""] = mid;
  const entries = entriesOf(value, label, where);
  if (!entries) {
    return { lines: [raw], header: false };
  }
  return {
    lines: [`${prefix}${head}${eol}`, ...render(entries, prefix, eol)],
    header: true,
  };
}

/** Converts one line: a marker line, a Docs: link after prose, or a continuation of a header line. */
function convertLine(
  raw: string,
  inHeader: boolean,
  where: string,
): LineResult {
  const eol = raw.endsWith("\r") ? "\r" : "";
  const line = eol === "" ? raw : raw.slice(0, -1);
  const marker = MARKER_LINE.exec(line);
  if (marker) {
    const [, prefix = "", label = "", value = ""] = marker;
    const entries = entriesOf(value, label, where);
    return {
      lines: entries ? render(entries, prefix, eol) : [raw],
      header: true,
    };
  }
  const afterProse = convertAfterProse(raw, line, eol, where);
  if (afterProse) {
    return afterProse;
  }
  const continuation = inHeader ? CONTINUATION.exec(line) : null;
  if (continuation) {
    const [, prefix = "", value = ""] = continuation;
    const entries = entriesOf(value, "Docs", where);
    if (entries) {
      return { lines: render(entries, prefix, eol), header: true };
    }
  }
  return { lines: [raw], header: false };
}

/** Converts the ADR-linking header lines of one code file's text, leaving every other line as it was. */
export function convertHeaderText(text: string, path: string): string {
  const out: string[] = [];
  let inHeader = false;
  for (const [index, raw] of text.split("\n").entries()) {
    const result = convertLine(raw, inHeader, `${path}:${index + 1}`);
    out.push(...result.lines);
    inHeader = result.header;
  }
  return out.join("\n");
}

/** Whether a path lies in a directory prefix: the directory itself or anything below it, never a longer name that starts the same way. */
function underPrefix(path: string, prefix: string): boolean {
  const directory = prefix.replace(/\/+$/, "");
  return (
    directory === "" || path === directory || path.startsWith(`${directory}/`)
  );
}

/** The files a tree rewrites: each code file whose header changes, within the prefix's directory when one is given; markdown is kb's, not a code header. Throws before any write when a header cannot convert. */
export function planAdrHeaderConversion(
  files: readonly TreeFile[],
  prefix = "",
): FileWrite[] {
  const writes: FileWrite[] = [];
  for (const file of files) {
    if (file.path.endsWith(".md") || !underPrefix(file.path, prefix)) {
      continue;
    }
    const text = convertHeaderText(file.text, file.path);
    if (text !== file.text) {
      writes.push({ path: file.path, text });
    }
  }
  return writes;
}

/** Reads every tracked code file under the repository root, skipping binary files. */
function readTree(root: string): TreeFile[] {
  const listed = execFileSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "utf8",
  });
  const files: TreeFile[] = [];
  for (const path of listed.split("\0")) {
    const full = join(root, path);
    // A symlink (a linked skill directory, say) is not a file of its own, and a deleted one has none.
    const stat = lstatSync(full, { throwIfNoEntry: false });
    if (path === "" || path.endsWith(".md") || !stat?.isFile()) {
      continue;
    }
    const bytes = readFileSync(full);
    if (!bytes.includes(0)) {
      files.push({ path, text: bytes.toString("utf8") });
    }
  }
  return files;
}

function main(): void {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trim();
  try {
    // An optional directory limits the run to one batch of the tree, such as tools/kore/src/platform.
    const writes = planAdrHeaderConversion(readTree(root), process.argv[2]);
    for (const write of writes) {
      writeFileSync(join(root, write.path), write.text);
    }
    console.log(`converted ADR headers in ${writes.length} files`);
  } catch (error) {
    if (!(error instanceof AdrHeaderShapeError)) {
      throw error;
    }
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
