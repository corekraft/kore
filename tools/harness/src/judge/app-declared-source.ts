import { parseAllDocuments } from "yaml";
import type { ChangedFile } from "./diff.js";

const APP_SOURCE = /^apps\/([^/]+)\/.*\.(kt|java|js|ts)$/;
const APP_FLAGS_FILE = /^apps\/[^/]+\/flags\.yaml$/;
const TEST_PATH = /(^|\/)(test|testFixtures)\/|\.(spec|test)\.(js|ts)$/;
const COVERED_PATH = [APP_FLAGS_FILE, /\.openapi\.(json|ya?ml)$/];
const QUOTED = /(["'`])([\w.-]+)\1/g;
const CONDITIONAL = /@ConditionalOnProperty\b/;
const CLASS_ANNOTATION = /^@ConditionalOnProperty\(/;
const MEMBER_ANNOTATION = /^\s+@ConditionalOnProperty\(/;
const NAME_ARGUMENT = /\bname\s*=\s*(\[[^\]]*\]|"[^"]*")/;
const HAVING_TRUE = /havingValue\s*=\s*["']true["']/;
const MATCH_IF_MISSING = /matchIfMissing/;
const BRANCH = /\b(if|when)\s*\(/;
const IMPORT = /^\s*import\s/;
const LINE_COMMENT = /(^|\s)\/\/.*$/;
const YAML_COMMENT = /(^|\s)#.*$/;
const YAML_FILE = /\.ya?ml$/;
const PROPERTIES_COMMENT = /^[#!]/;
const PROPERTY = /^([^\s=:]+)\s*[=:]?\s*(.*)$/;

export const appOf = (file: ChangedFile): string =>
  APP_SOURCE.exec(file.path)?.[1] ?? "";

const isTestPath = (path: string): boolean =>
  TEST_PATH.test(path) && !path.includes("/src/main/");

export const isAppSource = (file: ChangedFile): boolean =>
  !file.deleted && APP_SOURCE.test(file.path) && !isTestPath(file.path);

export const isCovered = (file: ChangedFile): boolean =>
  isAppSource(file) ||
  isTestPath(file.path) ||
  COVERED_PATH.some((pattern) => pattern.test(file.path));

const IDENTIFIER = /[\w$]/;
const WORD = /\w/;
const TRUE_AFTER = /^["']?\s*[:=]\s*["']?true\b/;
const DEFAULT_KEY = /\bdefault["']?\s*:(.*)$/;
const LONE_VALUE = /^\s*["']?(true|True|null|\d+)["']?\s*,?\s*$/;
const FALSE_VALUE = /^["']?false["']?$/;

export function mentions(text: string, name: string): boolean {
  for (
    let at = text.indexOf(name);
    at !== -1;
    at = text.indexOf(name, at + 1)
  ) {
    if (
      !WORD.test(text.charAt(at - 1)) &&
      !IDENTIFIER.test(text.charAt(at + name.length))
    ) {
      return true;
    }
  }
  return false;
}

export function setsTrue(text: string, name: string): boolean {
  for (
    let at = text.indexOf(name);
    at !== -1;
    at = text.indexOf(name, at + 1)
  ) {
    if (
      !IDENTIFIER.test(text.charAt(at - 1)) &&
      TRUE_AFTER.test(text.slice(at + name.length))
    ) {
      return true;
    }
  }
  return false;
}

export const envFormOf = (flag: string): string =>
  flag.replace(/\./g, "_").replace(/-/g, "").toUpperCase();

export const relaxedFormOf = (name: string): string =>
  name.toLowerCase().replace(/[-_]/g, "");

export const lineCommentsOut = (text: string): string =>
  text.replace(LINE_COMMENT, "").replace(YAML_COMMENT, "");

export const withoutComments = (text: string): string =>
  stripComments(text).code;

export function codeOf(text: string): string {
  return withoutComments(text)
    .split("\n")
    .map((line) => (IMPORT.test(line) ? "" : line))
    .join("\n");
}

export function unclosedCommentAt(text: string): number | undefined {
  const { openAt } = stripComments(text);
  return openAt === undefined
    ? undefined
    : text.slice(0, openAt).split("\n").length;
}

interface Stripped {
  code: string;
  openAt?: number;
}

interface Token {
  end: number;
  keep: string;
  unclosed?: boolean;
}

function stripComments(text: string): Stripped {
  let code = "";
  let at = 0;
  while (at < text.length) {
    const token = readToken(text, at);
    code += token.keep;
    if (token.unclosed === true) {
      return { code, openAt: at };
    }
    at = token.end;
  }
  return { code };
}

function readToken(text: string, at: number): Token {
  const ch = text.charAt(at);
  const next = text.charAt(at + 1);
  if (ch === "/" && next === "/") {
    return { end: stopAtNewline(text, at), keep: "" };
  }
  if (ch === "/" && next === "*") {
    return blockToken(text, at);
  }
  if (text.startsWith('"""', at)) {
    const close = text.indexOf('"""', at + 3);
    const end = close === -1 ? text.length : close + 3;
    return { end, keep: text.slice(at, end) };
  }
  if (ch === '"' || ch === "'") {
    const close = quoteEnd(text, at + 1, ch, true);
    const end = close === -1 ? stopAtNewline(text, at + 1) : close + 1;
    return { end, keep: text.slice(at, end) };
  }
  if (ch === "`") {
    const close = quoteEnd(text, at + 1, ch, false);
    const end = close === -1 ? text.length : close + 1;
    return { end, keep: text.slice(at, end) };
  }
  return { end: at + 1, keep: ch };
}

function blockToken(text: string, at: number): Token {
  const close = text.indexOf("*/", at + 2);
  if (close === -1) {
    return {
      end: text.length,
      keep: text.slice(at).replace(/[^\n]/g, ""),
      unclosed: true,
    };
  }
  return {
    end: close + 2,
    keep: text.slice(at, close + 2).replace(/[^\n]/g, ""),
  };
}

function quoteEnd(
  text: string,
  from: number,
  quote: string,
  stopsAtNewline: boolean,
): number {
  let at = from;
  while (at < text.length) {
    const ch = text.charAt(at);
    if (ch === "\\") {
      at += 2;
    } else if (ch === quote) {
      return at;
    } else if (stopsAtNewline && ch === "\n") {
      return -1;
    } else {
      at += 1;
    }
  }
  return -1;
}

function stopAtNewline(text: string, from: number): number {
  const newline = text.indexOf("\n", from);
  return newline === -1 ? text.length : newline;
}

export interface Setting {
  key: string;
  value: unknown;
}

export const isAppFlagsFile = (file: ChangedFile): boolean =>
  APP_FLAGS_FILE.test(file.path);

export const valueText = (line: string): string =>
  line.replace(/[,}\s]+$/, "").trim();

export const defaultValueOf = (line: string): string | undefined => {
  const match = DEFAULT_KEY.exec(line);
  return match === null ? undefined : valueText(match[1] ?? "");
};

export const loneValueOf = (line: string): string | undefined =>
  LONE_VALUE.exec(line)?.[1];

export const isFalseValue = (value: string): boolean => FALSE_VALUE.test(value);

export const isOff = (value: unknown): boolean =>
  value === false || value === "false";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function flatten(value: unknown, prefix: string, into: Setting[]): void {
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix === "" ? key : `${prefix}.${key}`, into);
    }
  } else if (prefix !== "") {
    into.push({ key: prefix, value });
  }
}

function yamlSettings(text: string): Setting[] | undefined {
  const documents = parseAllDocuments(text, { merge: true });
  if (documents.some((document) => document.errors.length > 0)) {
    return undefined;
  }
  const settings: Setting[] = [];
  for (const document of documents) {
    let value: unknown;
    try {
      value = document.toJS();
    } catch {
      return undefined;
    }
    flatten(value, "", settings);
  }
  return settings;
}

function propertySettings(text: string): Setting[] | undefined {
  const settings: Setting[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || PROPERTIES_COMMENT.test(line)) {
      continue;
    }
    const match = PROPERTY.exec(line);
    if (match === null) {
      return undefined;
    }
    settings.push({ key: match[1] ?? "", value: match[2] ?? "" });
  }
  return settings;
}

export function settingsOf(path: string, text: string): Setting[] | undefined {
  return YAML_FILE.test(path) ? yamlSettings(text) : propertySettings(text);
}

export function gatesOnLine(line: string, app: string): string[] {
  return CLASS_ANNOTATION.test(line) ? gateNamesOf(line, app) : [];
}

export interface NearGate {
  flag: string;
  kind: "branch" | "member";
}

export function nearGatesOnLine(line: string, app: string): NearGate[] {
  if (BRANCH.test(line)) {
    return namesIn(line, app).map((flag) => ({ flag, kind: "branch" }));
  }
  if (MEMBER_ANNOTATION.test(line)) {
    return gateNamesOf(line, app).map((flag) => ({ flag, kind: "member" }));
  }
  return [];
}

function gateNamesOf(line: string, app: string): string[] {
  const annotated =
    CONDITIONAL.test(line) &&
    HAVING_TRUE.test(line) &&
    !MATCH_IF_MISSING.test(line);
  if (!annotated) {
    return [];
  }
  const argument = NAME_ARGUMENT.exec(line)?.[1] ?? "";
  const names = [...argument.matchAll(QUOTED)].map((m) => m[2] ?? "");
  return names.length === 1 && names[0]?.startsWith(`${app}.`) === true
    ? names
    : [];
}

function namesIn(line: string, app: string): string[] {
  return [...line.matchAll(QUOTED)]
    .map((m) => m[2] ?? "")
    .filter((name) => name.startsWith(`${app}.`));
}
