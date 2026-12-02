const CALL = /(?<![\w$])([\w$]+)\(|\)\(/g;
const SPAWN_NAMES = new Set([
  "spawnSync",
  "spawn",
  "execFileSync",
  "execFile",
  "execSync",
  "exec",
]);
const GIT_PROGRAM = /^(?:["'`](?:\/[\w./-]+\/)?git["'`])$/;
const MAY_RUN_GIT =
  /^(?:["'`](?:(?:\/[\w./-]+\/)?(?:git|sh|bash|sandbox-exec)|claude)["'`])$/;
const STARTS_WITH_GIT = /^\s*["'`](?:\/[\w./-]+\/)?git["'`]/;
const NAMES_GIT = /\bgit\b/;
const MENTIONS_PROGRAM =
  /\bgit\b|["'`](?:\/[\w./-]+\/)?(?:sh|bash|sandbox-exec|claude)["'`]/;
const STRIPPED_DEFINITION =
  /cleanGitEnv\(|withoutGit\(|startsWith\(["']GIT_["']\)/;

const QUOTES = new Set(['"', "'", "`"]);
const OPENERS = new Set(["(", "[", "{"]);
const CLOSERS = new Set([")", "]", "}"]);
const MAX_DEPTH = 5;
const GIT_KEY = /^["']?GIT_/;

function walk(
  text: string,
  open: number,
  onComma: (index: number) => void,
): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (quote !== null) {
      if (ch === "\\") {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
    } else if (QUOTES.has(ch)) {
      quote = ch;
    } else if (OPENERS.has(ch)) {
      depth++;
    } else if (CLOSERS.has(ch)) {
      depth--;
      if (depth === 0) {
        return i;
      }
    } else if (ch === "," && depth === 1) {
      onComma(i);
    }
  }
  return text.length - 1;
}

function closeOf(text: string, open: number): number {
  return walk(text, open, () => undefined);
}

function partsOf(text: string, open: number): string[] {
  const commas: number[] = [];
  const close = walk(text, open, (index) => commas.push(index));
  const bounds = [open, ...commas, close];
  return bounds
    .slice(0, -1)
    .map((start, i) => text.slice(start + 1, bounds[i + 1]).trim())
    .filter((part) => part !== "");
}

function definitionOf(name: string, file: string): string | null {
  const escaped = name.replace(/\$/g, "\\$");
  const match = new RegExp(
    `\\b(?:const|let|var)\\s+${escaped}\\b[^=;]*=\\s*`,
  ).exec(file);
  if (match === null) {
    return null;
  }
  const start = match.index + match[0].length;
  if (file[start] === "{") {
    return file.slice(start, closeOf(file, start) + 1);
  }
  const end = file.indexOf(";", start);
  return file.slice(start, end === -1 ? undefined : end).trim();
}

function optionEnv(file: string, object: string): string | undefined {
  let env: string | undefined;
  for (const part of partsOf(object, 0)) {
    const spread = /^\.\.\.\s*([\w$]+)$/.exec(part);
    if (spread?.[1] !== undefined) {
      const definition = definitionOf(spread[1], file);
      const inner =
        definition?.startsWith("{") === true
          ? optionEnv(file, definition)
          : undefined;
      env = inner ?? env;
      continue;
    }
    const keyed = /^env\s*(?::([\s\S]*))?$/.exec(part);
    if (keyed !== null) {
      env = keyed[1]?.trim() ?? "env";
    }
  }
  return env;
}

function stripsGit(file: string, value: string, depth = 0): boolean {
  const trimmed = value.trim();
  const last = trimmed.startsWith("{")
    ? trimmed
    : (trimmed.split("??").pop() ?? "").trim();
  if (depth > MAX_DEPTH) {
    return false;
  }
  if (/^[\w$]+$/.test(last)) {
    const definition = definitionOf(last, file);
    if (definition === null) {
      return false;
    }
    return definition.startsWith("{")
      ? stripsGit(file, definition, depth + 1)
      : STRIPPED_DEFINITION.test(definition);
  }
  if (last.startsWith("{")) {
    return partsOf(last, 0).every((part) =>
      part.startsWith("...")
        ? stripsGit(file, part.slice(3), depth + 1)
        : !GIT_KEY.test(part),
    );
  }
  return STRIPPED_DEFINITION.test(last);
}

function objectOf(file: string, expression: string): string | null {
  if (expression.startsWith("{")) {
    return expression;
  }
  if (/^[\w$]+$/.test(expression)) {
    const definition = definitionOf(expression, file);
    return definition?.startsWith("{") === true ? definition : null;
  }
  return null;
}

function mayRunGit(name: string, args: string[]): boolean {
  const command = args[0] ?? "";
  if (SPAWN_NAMES.has(name)) {
    return MAY_RUN_GIT.test(command) || NAMES_GIT.test(args[1] ?? "");
  }
  return args.length >= 2 && GIT_PROGRAM.test(command);
}

export function unsafeSpawns(path: string, file: string): string[] {
  const found: string[] = [];
  if (!MENTIONS_PROGRAM.test(file)) {
    return found;
  }
  for (const match of file.matchAll(CALL)) {
    const at = match.index ?? 0;
    const name = match[1] ?? "";
    const open = at + match[0].length - 1;
    if (
      !SPAWN_NAMES.has(name) &&
      !STARTS_WITH_GIT.test(file.slice(open + 1, open + 64))
    ) {
      continue;
    }
    const args = partsOf(file, open);
    if (!mayRunGit(name, args)) {
      continue;
    }
    const object = args[2] === undefined ? null : objectOf(file, args[2]);
    const env = object === null ? undefined : optionEnv(file, object);
    if (env === undefined || !stripsGit(file, env)) {
      const line = file.slice(0, at).split("\n").length;
      found.push(`${path}:${line} ${match[0]}${args[0] ?? ""}`);
    }
  }
  return found;
}

export const withoutLine = (finding: string): string =>
  finding.replace(/:\d+ /, " ");

export function unexcused(
  findings: readonly string[],
  known: Readonly<Record<string, number>>,
): string[] {
  const left = new Map(Object.entries(known));
  return findings.filter((finding) => {
    const count = left.get(finding) ?? 0;
    if (count > 0) {
      left.set(finding, count - 1);
      return false;
    }
    return true;
  });
}

export function stale(
  findings: readonly string[],
  known: Readonly<Record<string, number>>,
): string[] {
  return Object.entries(known)
    .filter(
      ([key, count]) =>
        findings.filter((finding) => finding === key).length !== count,
    )
    .map(([key]) => key);
}
