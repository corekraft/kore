import { parseAllDocuments } from "yaml";
import type { ChangedFile } from "./diff.js";
import { APP_FLAG_FILE } from "./overlay-features.js";

const APP_SOURCE = /^apps\/([^/]+)\/.*\.(kt|java|js|ts)$/;
const TEST_PATH = /(^|\/)(test|testFixtures)\/|\.(spec|test)\.(js|ts)$/;
const COVERED_PATH = [
  /^apps\/[^/]+\/flags\.yaml$/,
  /\.openapi\.(json|ya?ml)$/,
  APP_FLAG_FILE,
  /^infra\/environments\/[^/]+\/environment\.yaml$/,
];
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

export const isAppSource = (file: ChangedFile): boolean =>
  !file.deleted && APP_SOURCE.test(file.path) && !TEST_PATH.test(file.path);

export const isCovered = (file: ChangedFile): boolean =>
  isAppSource(file) ||
  TEST_PATH.test(file.path) ||
  COVERED_PATH.some((pattern) => pattern.test(file.path));

const IDENTIFIER = /[\w$]/;
const WORD = /\w/;
const TRUE_AFTER = /^["']?\s*[:=]\s*["']?true\b/;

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

export function codeOf(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ""))
    .split("\n")
    .map((line) => (IMPORT.test(line) ? "" : line.replace(LINE_COMMENT, "")))
    .join("\n");
}

export interface Setting {
  key: string;
  value: unknown;
}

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
  const documents = parseAllDocuments(text);
  if (documents.some((document) => document.errors.length > 0)) {
    return undefined;
  }
  const settings: Setting[] = [];
  for (const document of documents) {
    flatten(document.toJS(), "", settings);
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
