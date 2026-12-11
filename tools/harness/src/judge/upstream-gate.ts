import { posix } from "node:path";
import type { ChangedFile, TrailLine } from "./diff.js";

export const UPSTREAM_RULE = "judge-upstream-gate";

export type UpstreamMode = "audit" | "enforce";

export interface GateTexts {
  readonly before: ReadonlyMap<string, string>;
  readonly after: ReadonlyMap<string, string>;
}

export const NO_GATE_TEXTS: GateTexts = { before: new Map(), after: new Map() };

export interface UpstreamGate {
  name: string;
  path: string;
  flags: string[];
}

export function upstreamGateModeOf(
  rules: readonly { rule: string; mode: string }[],
): UpstreamMode {
  return rules.some((r) => r.rule === UPSTREAM_RULE && r.mode === "enforce")
    ? "enforce"
    : "audit";
}

export function offEverywhere(
  overlays: readonly { features: Record<string, unknown> | null }[],
): Set<string> {
  if (overlays.some((o) => o.features === null)) {
    return new Set();
  }
  const values = new Map<string, unknown[]>();
  for (const { features } of overlays) {
    for (const [name, value] of Object.entries(features ?? {})) {
      values.set(name, [...(values.get(name) ?? []), value]);
    }
  }
  return new Set(
    [...values]
      .filter(([, seen]) => seen.every((v) => v === false))
      .map(([name]) => name),
  );
}

const DECLARATION =
  /(?:^|\n)[ \t]*(?:export[ \t]+)?function[ \t]+([A-Za-z_$][\w$]*)[ \t]*\(/g;
const DECLARATION_LINE = /\bfunction\s+[A-Za-z_$][\w$]*\s*\(/;
const CALL = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g;
const LITERAL = /"([^"\n]*)"|'([^'\n]*)'|`([^`\n$]*)`/g;
const THROW = /^throw\s/;

const declaredNames = (text: string): string[] =>
  [...text.matchAll(DECLARATION)].map((m) => m[1] ?? "");

function declarationOf(text: string, name: string): number | undefined {
  const found = [...text.matchAll(DECLARATION)].filter((m) => m[1] === name);
  const [only] = found;
  if (only === undefined || found.length !== 1) {
    return undefined;
  }
  return (only.index ?? 0) + only[0].length - 1;
}

function matching(
  text: string,
  at: number,
  open: string,
  shut: string,
): number | undefined {
  let depth = 0;
  for (let i = at; i < text.length; i += 1) {
    const c = text[i];
    if (c === open) {
      depth += 1;
    } else if (c === shut) {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return undefined;
}

function bodyOf(text: string, paren: number): string | undefined {
  const close = matching(text, paren, "(", ")");
  if (close === undefined) {
    return undefined;
  }
  const brace = text.indexOf("{", close + 1);
  if (brace === -1 || /[;=}]/.test(text.slice(close + 1, brace))) {
    return undefined;
  }
  const end = matching(text, brace, "{", "}");
  return end === undefined ? undefined : text.slice(brace + 1, end);
}

function refusalOf(body: string): string | undefined {
  const trimmed = body.trimStart();
  if (!THROW.test(trimmed)) {
    return undefined;
  }
  const end = trimmed.indexOf(";");
  return end === -1 ? trimmed : trimmed.slice(0, end);
}

function flagsNamed(statement: string, off: ReadonlySet<string>): string[] {
  const names = [...statement.matchAll(LITERAL)].map(
    (m) => m[1] ?? m[2] ?? m[3] ?? "",
  );
  return [...new Set(names.filter((n) => off.has(n)))].sort();
}

function refusesOn(
  text: string,
  name: string,
  off: ReadonlySet<string>,
): string[] | undefined {
  const paren = declarationOf(text, name);
  if (paren === undefined) {
    return undefined;
  }
  const body = bodyOf(text, paren);
  const statement = body === undefined ? undefined : refusalOf(body);
  if (statement === undefined) {
    return undefined;
  }
  const flags = flagsNamed(statement, off);
  return flags.length > 0 ? flags : undefined;
}

const IMPORT =
  /\bimport\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"'\n]+)["']/g;
const NAMED = /^\s*([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?\s*$/;

const withoutExtension = (path: string): string =>
  path.replace(/\.(ts|tsx|js|mjs)$/, "");

function importedFrom(
  text: string,
  caller: string,
  gate: string,
): Map<string, string> {
  const target = withoutExtension(gate);
  const named = new Map<string, string>();
  for (const [, list = "", spec = ""] of text.matchAll(IMPORT)) {
    if (
      !spec.startsWith(".") ||
      withoutExtension(posix.join(posix.dirname(caller), spec)) !== target
    ) {
      continue;
    }
    for (const part of list.split(",")) {
      const m = NAMED.exec(part);
      if (m?.[1] !== undefined) {
        named.set(m[2] ?? m[1], m[1]);
      }
    }
  }
  return named;
}

interface Scan {
  block: boolean;
  quote: string | undefined;
}

interface Step {
  at: number;
  code: string;
}

const freshScan = (): Scan => ({ block: false, quote: undefined });

function inBlock(line: string, at: number, scan: Scan): Step {
  if (line.startsWith("*/", at)) {
    scan.block = false;
    return { at: at + 2, code: "  " };
  }
  return { at: at + 1, code: " " };
}

function inQuote(line: string, at: number, scan: Scan): Step {
  const ch = line.charAt(at);
  if (ch === "\\") {
    return { at: at + 2, code: "  " };
  }
  if (ch === scan.quote) {
    scan.quote = undefined;
  }
  return { at: at + 1, code: " " };
}

function outside(line: string, at: number, scan: Scan): Step {
  const ch = line.charAt(at);
  const next = line.charAt(at + 1);
  if (ch === "/" && next === "/") {
    return { at: line.length, code: " ".repeat(line.length - at) };
  }
  if (ch === "/" && next === "*") {
    scan.block = true;
    return { at: at + 2, code: "  " };
  }
  if (ch === '"' || ch === "'" || ch === "`") {
    scan.quote = ch;
    return { at: at + 1, code: " " };
  }
  return { at: at + 1, code: ch };
}

function stepOf(line: string, at: number, scan: Scan): Step {
  if (scan.block) {
    return inBlock(line, at, scan);
  }
  return scan.quote === undefined
    ? outside(line, at, scan)
    : inQuote(line, at, scan);
}

function codeOf(line: string, scan: Scan): string {
  let code = "";
  let at = 0;
  while (at < line.length) {
    const step = stepOf(line, at, scan);
    code += step.code;
    at = step.at;
  }
  if (scan.quote !== "`") {
    scan.quote = undefined;
  }
  return code;
}

const MODIFIERS =
  "(?:(?:export|public|private|protected|static|async|readonly|override|abstract)\\s+)*";
const METHOD = new RegExp(
  `^\\s*${MODIFIERS}[A-Za-z_$][\\w$]*\\s*\\([^()]*\\)\\s*(?::[^=;{]*)?\\{\\s*$|^\\s*${MODIFIERS}[A-Za-z_$][\\w$]*\\s*\\([^()]*\\)\\s*:[^=;{]*;\\s*$`,
);

const SYNTAX = new Set(
  "async await catch for function if return switch typeof void while".split(
    " ",
  ),
);

const callsIn = (code: string): string[] =>
  DECLARATION_LINE.test(code) || METHOD.test(code)
    ? []
    : [...code.matchAll(CALL)]
        .map((m) => m[1] ?? "")
        .filter((name) => !SYNTAX.has(name));

function hunksOf(file: ChangedFile): TrailLine[][] {
  const hunks: TrailLine[][] = [];
  for (const line of file.trail) {
    if (line.start || hunks.length === 0) {
      hunks.push([line]);
    } else {
      hunks[hunks.length - 1]?.push(line);
    }
  }
  return hunks;
}

const hasCall = (text: string): boolean =>
  callsIn(codeOf(text, freshScan())).length > 0;

function calledIn(file: ChangedFile): Set<string> {
  const scan = freshScan();
  const names = new Set<string>();
  for (const hunk of hunksOf(file)) {
    const replaced = hunk.some((l) => l.kind === "removed" && hasCall(l.text));
    for (const line of hunk.filter((l) => l.kind !== "removed")) {
      const called = callsIn(codeOf(line.text, scan));
      if (line.kind === "added" && !replaced) {
        called.forEach((name) => names.add(name));
      }
    }
  }
  return names;
}

function callsGate(
  caller: ChangedFile,
  gate: string,
  name: string,
  texts: GateTexts,
): boolean {
  const calls = calledIn(caller);
  if (caller.path === gate) {
    return calls.has(name);
  }
  const named = importedFrom(
    texts.after.get(caller.path) ?? "",
    caller.path,
    gate,
  );
  return [...calls].some((local) => named.get(local) === name);
}

const sameFlags = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((flag, i) => flag === b[i]);

export function upstreamGates(
  sources: readonly ChangedFile[],
  off: ReadonlySet<string>,
  texts: GateTexts,
): UpstreamGate[] {
  if (off.size === 0) {
    return [];
  }
  return sources
    .filter((f) => !f.deleted && f.previousPath === f.path)
    .flatMap((f) => {
      const before = texts.before.get(f.path);
      const after = texts.after.get(f.path);
      if (before === undefined || after === undefined) {
        return [];
      }
      return declaredNames(before).flatMap((name) => {
        const flags = refusesOn(before, name, off);
        const head = refusesOn(after, name, off);
        return flags !== undefined &&
          head !== undefined &&
          sameFlags(flags, head) &&
          sources.some((caller) => callsGate(caller, f.path, name, texts))
          ? [{ name, path: f.path, flags }]
          : [];
      });
    });
}
