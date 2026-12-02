import type { ChangedFile } from "./diff.js";
import type { AuditFinding } from "./file-length.js";

export const CAST_ITEM = "type-cast";

const FIX =
  "replace the cast with a type guard or a corrected declared type (AGENTS.md, Strict types)";

const TYPESCRIPT = /\.[cm]?tsx?$/;

const BUILT_IN = new Set([
  "any",
  "bigint",
  "boolean",
  "never",
  "null",
  "number",
  "object",
  "string",
  "symbol",
  "undefined",
  "unknown",
  "void",
]);

const AS = /\bas\b/g;
const IMPORT_BRACES =
  /^\s*(?:import|export)(?:\s+type)?\s+(?:[\w$]+\s*,\s*)?\{[^{}()=;]*$/;
const ALIAS_LINE = /^\s*(?:type\s+)?[\w$]+\s+as\s+[\w$]+\s*,?\s*(?:\}.*)?$/;

function codeOf(line: string): string {
  if (/^\s*(?:\/\/|\/\*|\*)/.test(line)) {
    return "";
  }
  return line
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""')
    .replace(/\/\/.*$/, "")
    .replace(/\/\*.*?\*\//g, "");
}

function isAlias(before: string, line: string, target: string): boolean {
  return (
    /\*\s*$/.test(before) ||
    IMPORT_BRACES.test(before) ||
    (ALIAS_LINE.test(line) && !BUILT_IN.has(target))
  );
}

function castsIn(code: string): string[] {
  const phrases: string[] = [];
  for (const match of code.matchAll(AS)) {
    const at = match.index;
    const before = code.slice(0, at);
    const after = code.slice(at + 2);
    const target = /^\s+([\w$]+|[{[(<])/.exec(after)?.[1];
    if (
      target === undefined ||
      target === "const" ||
      isAlias(before, code, target) ||
      /\bas\s+unknown\s*$/.test(before)
    ) {
      continue;
    }
    phrases.push(
      /^\s+unknown\s+as\b/.test(after) ? "as unknown as" : `as ${target}`,
    );
  }
  return phrases;
}

export function castAudit(files: readonly ChangedFile[]): AuditFinding[] {
  return files
    .filter((f) => !f.deleted && TYPESCRIPT.test(f.path))
    .flatMap((f) =>
      f.addedLines.flatMap(({ line, text }) =>
        castsIn(codeOf(text)).map((detail) => ({
          item: CAST_ITEM,
          file: f.path,
          line,
          detail,
          fix: FIX,
        })),
      ),
    );
}
