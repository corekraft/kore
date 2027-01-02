import type { Kind } from "./schema-kinds.js";

const SANDBOX_ARCHIVED_KINDS: readonly Kind[] = ["sandbox.archived"];

const TOKEN_PREFIXES: readonly string[] = [
  ["sk", "ant", ""].join("-"),
  ["ghp", ""].join("_"),
  ["gho", ""].join("_"),
  ["ghu", ""].join("_"),
  ["ghs", ""].join("_"),
  ["ghr", ""].join("_"),
  ["github", "pat", ""].join("_"),
  ["AK", "IA"].join(""),
  ["AS", "IA"].join(""),
];

const holdsTokenPrefix = (value: string) =>
  TOKEN_PREFIXES.some((prefix) => value.includes(prefix));

const holdsAccessPart = (value: string) =>
  value.includes("?") ||
  value.includes("#") ||
  /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]*@/.test(value) ||
  /^\/\/[^/?#]*@/.test(value);

const isPointer = (value: unknown) =>
  typeof value === "string" &&
  value.length > 0 &&
  !holdsTokenPrefix(value) &&
  !holdsAccessPart(value);

const HINT =
  "must be a non-empty string without a token prefix, query, fragment or user info";

export interface SandboxOrigin {
  sandbox: string;
  suborg: string;
  transcript: string;
  telemetry: string;
}

export const SANDBOX_RULES = [
  {
    field: "sandbox",
    check: isPointer,
    hint: HINT,
    kinds: SANDBOX_ARCHIVED_KINDS,
  },
  {
    field: "suborg",
    check: isPointer,
    hint: HINT,
    kinds: SANDBOX_ARCHIVED_KINDS,
  },
  {
    field: "transcript",
    check: isPointer,
    hint: HINT,
    kinds: SANDBOX_ARCHIVED_KINDS,
  },
  {
    field: "telemetry",
    check: isPointer,
    hint: HINT,
    kinds: SANDBOX_ARCHIVED_KINDS,
  },
] as const;
