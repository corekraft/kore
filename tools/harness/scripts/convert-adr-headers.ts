import type { Runner } from "../src/runtime/index.js";
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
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

export class AdrHeaderShapeError extends Error {}

const MARKER_LINE = /^(\s*(?:\/\/|#|\*|--|<!--)\s*)(Docs|Plan|ADR):\s+(.*)$/;
const MID_LINE =
  /^(\s*(?:\/\/|#|\*|--|<!--)\s*)(.*?\S)\s+(Docs|Plan):\s+(docs\/decisions\/.*)$/;
const CONTINUATION =
  /^(\s*(?:\/\/|#|\*|--|<!--)\s*)(?:(?:and|or)\s+)?(docs\/decisions\/.*)$/;
const ADR_PATH =
  /docs\/decisions\/(\d{4})-[a-z0-9._-]*[a-z0-9]\.md(?![A-Za-z0-9._-])(?:#([A-Za-z0-9_-]+))?/g;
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

interface LineResult {
  lines: string[];
  header: boolean;
}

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

function underPrefix(path: string, prefix: string): boolean {
  const directory = prefix.replace(/\/+$/, "");
  return (
    directory === "" || path === directory || path.startsWith(`${directory}/`)
  );
}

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

export interface TreeIO {
  isFile(path: string): boolean;
  read(path: string): Uint8Array;
}

export class GitError extends Error {}

async function git(
  runner: Runner,
  args: readonly string[],
  cwd?: string,
): Promise<string> {
  const result = await runner.run(
    "git",
    args,
    cwd === undefined ? {} : { cwd },
  );
  if (result.code !== 0) {
    throw new GitError(
      `git ${args.join(" ")} exited ${result.code}: ${result.stderr.trim()}. Run this script from the repository root of a kore checkout, with git on PATH.`,
    );
  }
  return result.stdout;
}

export async function repositoryRoot(runner: Runner): Promise<string> {
  return (await git(runner, ["rev-parse", "--show-toplevel"])).trim();
}

export async function trackedPaths(
  runner: Runner,
  root: string,
): Promise<string[]> {
  return (await git(runner, ["ls-files", "-z"], root))
    .split("\0")
    .filter((path) => path !== "");
}

export async function readRepositoryTree(
  runner: Runner,
  root: string,
  io: TreeIO,
): Promise<TreeFile[]> {
  const files: TreeFile[] = [];
  for (const path of await trackedPaths(runner, root)) {
    if (path.endsWith(".md") || !io.isFile(path)) {
      continue;
    }
    const bytes = io.read(path);
    if (!bytes.includes(0)) {
      files.push({ path, text: new TextDecoder().decode(bytes) });
    }
  }
  return files;
}

function nodeTree(root: string): TreeIO {
  return {
    isFile: (path) =>
      lstatSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true,
    read: (path) => readFileSync(join(root, path)),
  };
}

function registerTsSpecifiers(): void {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        if (specifier.endsWith(".js") && context.parentURL !== undefined) {
          const source = new URL(
            `${specifier.slice(0, -".js".length)}.ts`,
            context.parentURL,
          );
          if (existsSync(fileURLToPath(source))) {
            return { url: source.href, shortCircuit: true };
          }
        }
        throw error;
      }
    },
  });
}

async function main(): Promise<void> {
  registerTsSpecifiers();
  const { ProcessRunner } = await import("../src/runtime/index.js");
  const runner = new ProcessRunner();
  try {
    const root = await repositoryRoot(runner);
    const files = await readRepositoryTree(runner, root, nodeTree(root));
    const writes = planAdrHeaderConversion(files, process.argv[2]);
    for (const write of writes) {
      writeFileSync(join(root, write.path), write.text);
    }
    console.log(`converted ADR headers in ${writes.length} files`);
  } catch (error) {
    if (!(error instanceof AdrHeaderShapeError || error instanceof GitError)) {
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
  void main();
}
