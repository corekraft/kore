import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { codeWayFiles } from "./code-way.js";

export interface Written {
  path: string;
  content: Buffer;
}

export interface Deleted {
  path: string;
  deleted: true;
}

export type Item = Written | Deleted;

export interface Body {
  ticket: number;
  base: string;
  digest: string;
  files: Item[];
  named: string[];
}

export const MODE = "100644";
const MAX_FILES = 200;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 5 * MAX_FILE_BYTES;
const FORBIDDEN_NAMES = new Set(["agents.md", "claude.md"]);

export const sha256 = (bytes: Buffer | string): string =>
  createHash("sha256").update(bytes).digest("hex");

export const writtenLine = (path: string, bytes: Buffer): string =>
  `${path}\0${MODE}\0${sha256(bytes)}\n`;

export const deletedLine = (path: string): string => `${path}\0deleted\n`;

export const digestText = (
  ticket: number,
  base: string,
  lines: string[],
): string => sha256(`${ticket}\n${base}\n${lines.join("")}`);

export async function readResult(
  resultFile: string,
): Promise<{ body: Body; digest: string }> {
  const text = await readFile(resultFile, "utf8").catch(() => {
    throw new Error(
      "The result file cannot be read. Pass the path of a result.json file that exists.",
    );
  });
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(
      "The result file is not JSON. Write the result as one JSON object, then rerun.",
    );
  }
  const body = parseBody(value);
  const lines = body.files.map((item) =>
    "content" in item
      ? writtenLine(item.path, item.content)
      : deletedLine(item.path),
  );
  const digest = digestText(body.ticket, body.base, lines);
  if (digest !== body.digest) {
    throw new Error(
      "The digest in the result does not match its files, so nothing was written. Recompute the digest from the files, then rerun.",
    );
  }
  return { body, digest };
}

export async function readNamed(resultFile: string): Promise<string[]> {
  return (await readResult(resultFile)).body.named;
}

const byPath = (a: Item, b: Item): number =>
  Buffer.compare(Buffer.from(a.path), Buffer.from(b.path));

function parseBody(value: unknown): Body {
  const record = (value ?? {}) as Record<string, unknown>;
  const { ticket, base, digest, files, named } = record;
  if (
    typeof ticket !== "number" ||
    !Number.isSafeInteger(ticket) ||
    ticket < 1
  ) {
    throw new Error(
      "The result's ticket is not a positive whole number. Set ticket to the ticket number.",
    );
  }
  if (typeof base !== "string" || !/^[0-9a-f]{40}$/u.test(base)) {
    throw new Error(
      "The result's base is not a full 40-character commit id. Set base to the commit that the worktree starts on.",
    );
  }
  if (typeof digest !== "string" || !/^[0-9a-f]{64}$/u.test(digest)) {
    throw new Error(
      "The result's digest is not 64 hex characters. Set digest to the SHA-256 of the result.",
    );
  }
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("The result lists no file. Add at least one file to it.");
  }
  if (files.length > MAX_FILES) {
    throw new Error(
      `The result lists ${files.length} files; the limit is ${MAX_FILES}. Split the change into smaller results.`,
    );
  }
  const items = files
    .map((entry, index) => parseItem(entry, index, ticket))
    .sort(byPath);
  const paths = items.map((item) => item.path);
  if (new Set(paths).size !== paths.length) {
    throw new Error(
      "The result lists one path twice. Keep one entry for each path.",
    );
  }
  if (
    !Array.isArray(named) ||
    new Set(named).size !== named.length ||
    !named.every((path) => paths.includes(path))
  ) {
    throw new Error(
      "The named list must hold each path at most once, and each entry must be a path of the files. Set named to the paths of the files that the check names to the reader.",
    );
  }
  const total = items.reduce(
    (sum, item) => sum + ("content" in item ? item.content.length : 0),
    0,
  );
  if (total > MAX_TOTAL_BYTES) {
    throw new Error(
      "The result holds more than 5 MiB of content. Keep the total at 5 MiB or less.",
    );
  }
  return { ticket, base, digest, files: items, named: named as string[] };
}

function parseItem(value: unknown, index: number, ticket: number): Item {
  const label = `Refused file ${index + 1}`;
  const entry = (value ?? {}) as Record<string, unknown>;
  if (typeof entry.path !== "string") {
    throw new Error(
      `${label}: its path is not a string. Give it a string path.`,
    );
  }
  const problem = pathProblem(entry.path, ticket);
  if (problem !== undefined) {
    throw new Error(`${label}: its path ${problem}. ${pathRule(ticket)}`);
  }
  if (entry.deleted === true) {
    if (codeWayFiles(ticket) !== undefined) {
      throw new Error(
        `${label}: the ticket ${ticket} may not delete a file. Keep the file and change it, or remove the entry, then rerun.`,
      );
    }
    return { path: entry.path, deleted: true };
  }
  if (entry.mode !== MODE) {
    throw new Error(
      `${label}: its mode is not ${MODE}. Set mode to "${MODE}"; links and other modes are refused.`,
    );
  }
  if (typeof entry.content !== "string") {
    throw new Error(
      `${label}: its content is not base64 text. Encode the file bytes as base64.`,
    );
  }
  const content = Buffer.from(entry.content, "base64");
  if (content.length > MAX_FILE_BYTES) {
    throw new Error(
      `${label}: it is over 1 MiB. Keep each file at 1 MiB or less.`,
    );
  }
  return { path: entry.path, content };
}

function pathRule(ticket: number): string {
  const ways = codeWayFiles(ticket);
  if (ways !== undefined) {
    return `Keep each path to one of these files: ${ways.join(", ")}.`;
  }
  return "Keep each path to a .md file below docs/, outside docs/agents/, that names neither AGENTS.md nor CLAUDE.md.";
}

function pathProblem(path: string, ticket: number): string | undefined {
  const parts = path.split("/");
  if (
    Array.from(path).some(
      (char) => char.charCodeAt(0) < 0x20 || char === "\x7f",
    )
  ) {
    return "has a control character";
  }
  if (parts.includes("..")) {
    return "has a .. part";
  }
  if (parts.includes("") || parts.includes(".")) {
    return "has an empty or . part";
  }
  const ways = codeWayFiles(ticket);
  if (ways !== undefined) {
    return ways.includes(path)
      ? undefined
      : "is not one of the files that the ticket may change";
  }
  if (!path.startsWith("docs/") || !path.endsWith(".md")) {
    return "is not a .md file below docs/";
  }
  if (path.startsWith("docs/agents/")) {
    return "is below docs/agents/";
  }
  if (parts.some((part) => FORBIDDEN_NAMES.has(part.toLowerCase()))) {
    return "names AGENTS.md or CLAUDE.md";
  }
  return undefined;
}
