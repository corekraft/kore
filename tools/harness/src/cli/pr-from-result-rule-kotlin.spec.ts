import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as rule from "./pr-from-result-rule.js";

const REPO = fileURLToPath(new URL("../../../../", import.meta.url));
const TICKET_FILES =
  "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/work/TicketFiles.kt";
const PROTECTED_FILES =
  "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/result/ProtectedFiles.kt";
const SECRET_FORMS =
  "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/result/SecretForms.kt";
const CREDENTIAL_FORMS =
  "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/credentials/ClaudeCredentialForms.kt";

const kotlin = (path: string): string => readFileSync(`${REPO}${path}`, "utf8");

const blockOf = (text: string, name: string): string => {
  const start = text.search(new RegExp(`val ${name}\\b`, "u"));
  if (start < 0) {
    throw new Error(
      `No declaration named ${name} in the Kotlin rule. Rename the list in the TypeScript rule, or restore the name in Kotlin, then rerun.`,
    );
  }
  const next = text
    .slice(start + 1)
    .search(/\n {4}(?:private |fun |internal )/u);
  return next < 0 ? text.slice(start) : text.slice(start, start + 1 + next);
};

const quoted = (block: string): string[] =>
  [...block.replace(/"""[\s\S]*?"""/gu, "").matchAll(/"([^"\\]*)"/gu)].map(
    (match) => match[1] ?? "",
  );

const raw = (block: string): string[] =>
  [...block.matchAll(/"""([\s\S]*?)"""/gu)].map((match) => match[1] ?? "");

const folders = (block: string): string[] =>
  [...block.matchAll(/^\s*listOf\((.*)\),?$/gmu)].map((match) =>
    quoted(match[1] ?? "").join("/"),
  );

const ticketFiles = kotlin(TICKET_FILES);
const protectedFiles = kotlin(PROTECTED_FILES);
const secretForms = kotlin(SECRET_FORMS);
const credentialForms = kotlin(CREDENTIAL_FORMS);

const sourceOf = (pattern: RegExp): string =>
  pattern.source.replace(/\\\//gu, "/");

const anchored = (form: string): string => `^(?:${form})$`;

const possessiveAsGreedy = (form: string): string =>
  form.replace(/\*\+/gu, "*");

const kotlinPrefix = (): string =>
  quoted(
    blockOf(credentialForms, "prefix").match(/listOf\(([^)]*)\)/u)?.[1] ?? "",
  ).join("-");

const cases: [string, () => unknown, () => unknown][] = [
  [
    "refused folders",
    () => folders(blockOf(ticketFiles, "refusedFolders")),
    () => rule.REFUSED_FOLDERS.map((folder) => folder.join("/")),
  ],
  [
    "refused words",
    () => quoted(blockOf(ticketFiles, "refusedWords")),
    () => [...rule.REFUSED_WORDS],
  ],
  [
    "refused names",
    () => quoted(blockOf(ticketFiles, "refusedNames")),
    () => [...rule.REFUSED_NAMES],
  ],
  [
    "image files",
    () => quoted(blockOf(ticketFiles, "imageFiles")),
    () => [...rule.IMAGE_FILES],
  ],
  [
    "prod token form",
    () => raw(blockOf(ticketFiles, "prodToken"))[0],
    () => sourceOf(rule.PROD_TOKEN_PATTERN),
  ],
  [
    "key file form",
    () => raw(blockOf(ticketFiles, "keyFile"))[0],
    () => sourceOf(rule.KEY_FILE_PATTERN),
  ],
  [
    "protected folders from the root",
    () => quoted(blockOf(protectedFiles, "foldersFromTheRoot")),
    () => [...rule.PROTECTED_FOLDERS_FROM_THE_ROOT],
  ],
  [
    "protected folders at each depth",
    () => quoted(blockOf(protectedFiles, "foldersAtEachDepth")),
    () => [...rule.PROTECTED_FOLDERS_AT_EACH_DEPTH],
  ],
  [
    "protected file names",
    () => quoted(blockOf(protectedFiles, "fileNames")),
    () => [...rule.PROTECTED_FILE_NAMES],
  ],
  [
    "protected name prefixes",
    () => quoted(blockOf(protectedFiles, "namePrefixes")),
    () => [...rule.PROTECTED_NAME_PREFIXES],
  ],
  [
    "hook configuration form",
    () => anchored(raw(blockOf(protectedFiles, "hookConfiguration"))[0] ?? ""),
    () => sourceOf(rule.HOOK_CONFIGURATION_PATTERN),
  ],
  [
    "mise configuration form",
    () => anchored(raw(blockOf(protectedFiles, "miseConfiguration"))[0] ?? ""),
    () => sourceOf(rule.MISE_CONFIGURATION_PATTERN),
  ],
  [
    "secret forms",
    () => raw(blockOf(secretForms, "otherForms")).map(possessiveAsGreedy),
    () => rule.SECRET_PATTERNS.map(sourceOf),
  ],
  [
    "credential forms",
    () => [
      ...quoted(blockOf(credentialForms, "forms")).map((form) =>
        form.replace("$prefix", kotlinPrefix()),
      ),
      ...raw(blockOf(credentialForms, "forms")),
    ],
    () => rule.CREDENTIAL_PATTERNS.map(sourceOf),
  ],
  [
    "credential marks",
    () => [kotlinPrefix(), ...quoted(blockOf(credentialForms, "marks"))],
    () => [...rule.CREDENTIAL_MARKS],
  ],
];

describe("the lists of the TypeScript rule, against the Kotlin rule", () => {
  it.each(cases)(
    "keeps the %s equal to the Kotlin rule",
    (_name, fromKotlin, fromTypeScript) => {
      expect(fromTypeScript()).toEqual(fromKotlin());
    },
  );
});
