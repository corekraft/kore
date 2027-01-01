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
const HAVING_TRUE = /havingValue\s*=\s*["']true["']/;
const MATCH_IF_MISSING = /matchIfMissing/;
const BRANCH = /\b(if|when)\s*\(/;
const NEGATED = /!/;
const IMPORT = /^\s*import\s/;
const LINE_COMMENT = /(^|\s)\/\/.*$/;
const YAML_COMMENT = /(^|\s)#.*$/;

export const appOf = (file: ChangedFile): string =>
  APP_SOURCE.exec(file.path)?.[1] ?? "";

export const isAppSource = (file: ChangedFile): boolean =>
  !file.deleted && APP_SOURCE.test(file.path) && !TEST_PATH.test(file.path);

export const isCovered = (file: ChangedFile): boolean =>
  isAppSource(file) ||
  TEST_PATH.test(file.path) ||
  COVERED_PATH.some((pattern) => pattern.test(file.path));

const IDENTIFIER = /[\w$]/;
const TRUE_AFTER = /^["']?\s*[:=]\s*["']?true\b/;

export function mentions(text: string, name: string): boolean {
  for (
    let at = text.indexOf(name);
    at !== -1;
    at = text.indexOf(name, at + 1)
  ) {
    if (
      !IDENTIFIER.test(text.charAt(at - 1)) &&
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

export const lineCommentsOut = (text: string): string =>
  text.replace(LINE_COMMENT, "").replace(YAML_COMMENT, "");

export function codeOf(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ""))
    .split("\n")
    .map((line) => (IMPORT.test(line) ? "" : line.replace(LINE_COMMENT, "")))
    .join("\n");
}

function namesIn(line: string, app: string): string[] {
  return [...line.matchAll(QUOTED)]
    .map((m) => m[2] ?? "")
    .filter((name) => name.startsWith(`${app}.`));
}

export function gatesOnLine(line: string, app: string): string[] {
  const annotated =
    CONDITIONAL.test(line) &&
    HAVING_TRUE.test(line) &&
    !MATCH_IF_MISSING.test(line);
  const branched = BRANCH.test(line) && !NEGATED.test(line);
  return annotated || branched ? namesIn(line, app) : [];
}
