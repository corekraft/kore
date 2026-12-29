import { JudgeError } from "../judge/index.js";
import { secretFoundIn } from "./pr-from-result-readings.js";
import {
  HOOK_CONFIGURATION_PATTERN,
  IMAGE_FILES,
  KEY_FILE_PATTERN,
  MISE_CONFIGURATION_PATTERN,
  NAME_LIMIT,
  PROD_TOKEN_PATTERN,
  PROTECTED_FILE_NAMES,
  PROTECTED_FOLDERS_AT_EACH_DEPTH,
  PROTECTED_FOLDERS_FROM_THE_ROOT,
  PROTECTED_NAME_PREFIXES,
  REFUSED_FOLDERS,
  REFUSED_NAMES,
  REFUSED_WORDS,
} from "./pr-from-result-rule-lists.js";

export * from "./pr-from-result-rule-lists.js";

const ALLOWED_SUFFIX_FOLDERS = new Set(["bff", "frontend"]);
const DOCS_EXCLUDED_FOLDERS = new Set(["decisions", "ideas", "agents"]);

export function listedBy(body: string): string[] {
  const lines = body.split(/\r?\n|\r/u);
  const start = lines.findIndex((line) => line.trim() === "## Files");
  if (start < 0) {
    return [];
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("#"));
  const section = end < 0 ? rest : rest.slice(0, end);
  return section
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => unquoted(line.slice(2).trim()))
    .filter((entry) => entry.length > 0);
}

function unquoted(text: string): string {
  return text.length >= 2 && text.startsWith("`") && text.endsWith("`")
    ? text.slice(1, -1)
    : text;
}

export function checkedBy(body: string): string[] {
  const entries = listedBy(body);
  const refusedName = refusedEntry(entries);
  if (refusedName !== undefined) {
    const shown = nameable(refusedName)
      ? `\`${refusedName}\``
      : "an entry with characters that a name may not hold";
    throw new JudgeError(
      `The section Files of the ticket names ${shown}, which a fixed rule refuses, so nothing was unpacked; remove that entry from the section Files on GitHub, then rerun.`,
    );
  }
  return entries;
}

export function refusedEntry(entries: readonly string[]): string | undefined {
  return entries.find((entry) => !startable(entry));
}

export function allows(entries: readonly string[], path: string): boolean {
  return entries.some((entry) =>
    entry.endsWith("/") ? path.startsWith(entry) : path === entry,
  );
}

export type Refusal = "unnamed" | "fixed";

export function refusalOf(
  entries: readonly string[],
  path: string,
): Refusal | undefined {
  if (!allows(entries, path)) {
    return "unnamed";
  }
  return allowedForm(path) && !refused(path) ? undefined : "fixed";
}

export function permits(entries: readonly string[], path: string): boolean {
  return refusalOf(entries, path) === undefined;
}

export function nameable(path: string): boolean {
  return (
    path.length <= NAME_LIMIT &&
    /^[ -~]*$/u.test(path) &&
    !secretFoundIn(Buffer.from(path, "utf8"))
  );
}

export function protectedHolds(path: string): boolean {
  const lower = path.toLowerCase();
  const parts = lower.split("/");
  const last = parts[parts.length - 1] ?? "";
  return (
    parts.some((part) => PROTECTED_FOLDERS_AT_EACH_DEPTH.includes(part)) ||
    PROTECTED_FOLDERS_FROM_THE_ROOT.some(
      (folder) =>
        lower === folder ||
        lower.startsWith(`${folder}/`) ||
        folder.startsWith(`${lower}/`),
    ) ||
    PROTECTED_FILE_NAMES.includes(last) ||
    PROTECTED_NAME_PREFIXES.some((prefix) => last.startsWith(prefix)) ||
    HOOK_CONFIGURATION_PATTERN.test(last) ||
    MISE_CONFIGURATION_PATTERN.test(last)
  );
}

function startable(entry: string): boolean {
  return entry.endsWith("/")
    ? atOrBelowRoot(entry) && !refused(entry)
    : permits([entry], entry);
}

function atOrBelowRoot(folder: string): boolean {
  const parts = folder.replace(/\/+$/u, "").split("/");
  const appSource =
    parts.length >= 3 && parts[0] === "apps" && parts[2] === "src";
  const appNestedSource =
    parts.length >= 4 &&
    parts[0] === "apps" &&
    ALLOWED_SUFFIX_FOLDERS.has(parts[2] ?? "") &&
    parts[3] === "src";
  const tool =
    parts.length >= 3 &&
    parts[0] === "tools" &&
    parts[1] === "kore" &&
    (parts[2] === "src" || parts[2] === "integration");
  return appSource || appNestedSource || tool || parts[0] === "docs";
}

function allowedForm(path: string): boolean {
  const parts = path.split("/");
  const appSource =
    parts.length >= 4 && parts[0] === "apps" && parts[2] === "src";
  const appNestedSource =
    parts.length >= 5 &&
    parts[0] === "apps" &&
    ALLOWED_SUFFIX_FOLDERS.has(parts[2] ?? "") &&
    parts[3] === "src";
  const tool =
    parts.length >= 4 &&
    parts[0] === "tools" &&
    parts[1] === "kore" &&
    (parts[2] === "src" || parts[2] === "integration");
  const docs =
    parts[0] === "docs" &&
    path.endsWith(".md") &&
    !parts.some((part) => DOCS_EXCLUDED_FOLDERS.has(part));
  return (
    appSource || appNestedSource || tool || docs || IMAGE_FILES.includes(path)
  );
}

function refused(path: string): boolean {
  const lower = path.toLowerCase();
  const parts = lower.replace(/\/+$/u, "").split("/");
  return (
    unsafe(path, parts) ||
    protectedHolds(path.replace(/\/+$/u, "")) ||
    parts.includes("keys") ||
    KEY_FILE_PATTERN.test(lower) ||
    PROD_TOKEN_PATTERN.test(lower) ||
    lower.startsWith("docs/agents/") ||
    (parts[0] === "docs" &&
      (parts.includes("decisions") || parts.includes("ideas"))) ||
    parts.some(refusedSegment) ||
    REFUSED_FOLDERS.some((folder) => startsWithSegments(parts, folder))
  );
}

function refusedSegment(segment: string): boolean {
  const stem = segment.replace(/^\.+/u, "").split(".")[0] ?? "";
  return (
    REFUSED_WORDS.some((word) => segment.includes(word)) ||
    authNotAuthor(segment) ||
    REFUSED_NAMES.includes(segment) ||
    REFUSED_NAMES.includes(stem) ||
    segment.startsWith("gate-") ||
    segment.includes("-gate")
  );
}

function authNotAuthor(segment: string): boolean {
  return [...segment.matchAll(/auth/gu)].some((match) => {
    const at = match.index ?? 0;
    return (
      !segment.startsWith("author", at) || segment.startsWith("authoriz", at)
    );
  });
}

function startsWithSegments(
  parts: readonly string[],
  prefix: readonly string[],
): boolean {
  return (
    parts.length >= prefix.length &&
    prefix.every((part, index) => parts[index] === part)
  );
}

function unsafe(entry: string, parts: readonly string[]): boolean {
  return (
    entry.startsWith("/") ||
    entry.includes("..") ||
    /[^ -~]|\\/u.test(entry) ||
    parts.some((part) => part === "" || part === "." || part === ".git")
  );
}
