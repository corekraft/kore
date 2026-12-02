import { posix } from "node:path";
import {
  commandOf,
  rawSegments,
  shellText,
  type RawWord,
} from "./guard-shell.js";
import { warn, type Finding, type GuardContext } from "./guard-verdict.js";

const WALKABLE = (pattern: string): boolean =>
  !pattern.startsWith("..") && !pattern.includes("**");

const expandHome = (pattern: string, home: string): string =>
  pattern === "~" || pattern.startsWith("~/")
    ? home + pattern.slice(1)
    : pattern;

async function matches(
  ctx: GuardContext,
  pattern: string,
  directory: string,
): Promise<boolean> {
  const expanded = expandHome(pattern, ctx.home);
  if (!WALKABLE(expanded)) {
    return false;
  }
  return ctx.globMatches(expanded, directory).catch(() => false);
}

const UNKNOWN_TARGET = /[$~`]|^-/;

function afterCd(
  directory: string | undefined,
  target: string | undefined,
): string | undefined {
  if (target === undefined || UNKNOWN_TARGET.test(target)) {
    return undefined;
  }
  if (target.startsWith("/")) {
    return posix.resolve(target);
  }
  return directory === undefined ? undefined : posix.resolve(directory, target);
}

interface LocatedGlob {
  readonly word: RawWord;
  readonly directory: string;
}

function globsIn(
  segments: readonly RawWord[][],
  cwd: string,
  subshell: boolean,
  patterns: ReadonlySet<RawWord>,
): LocatedGlob[] {
  let directory: string | undefined = cwd;
  const globs: LocatedGlob[] = [];
  for (const segment of segments) {
    for (const word of segment) {
      if (
        directory !== undefined &&
        word.glob &&
        !word.text.includes("$") &&
        !patterns.has(word)
      ) {
        globs.push({ word, directory });
      }
    }
    const { name, args } = commandOf(segment.map((word) => word.text));
    if (name === "cd") {
      directory = subshell ? undefined : afterCd(directory, args[0]);
    }
  }
  return globs;
}

const PATTERN_TOOLS = new Set(["grep", "egrep", "fgrep", "rg", "sed", "awk"]);
const COMPARISON = new Set(["==", "=", "!=", "=~"]);

function patternOf(args: readonly RawWord[]): RawWord | undefined {
  const explicit = args.findIndex(
    (word) => word.text === "-e" || word.text === "--regexp",
  );
  if (explicit >= 0) {
    return args[explicit + 1];
  }
  if (args.some((word) => word.text === "-f" || word.text === "--file")) {
    return undefined;
  }
  return args.find((word) => !word.text.startsWith("-"));
}

interface PatternScan {
  readonly patterns: Set<RawWord>;
  inCase: boolean;
  inDoubleBracket: boolean;
}

function scanCase(segment: readonly RawWord[], scan: PatternScan): void {
  const head = segment[0] as RawWord;
  if (scan.inCase) {
    if (head.text === "esac") {
      scan.inCase = false;
    } else {
      scan.patterns.add(head);
    }
    return;
  }
  const inAt = segment.findIndex((word) => word.text === "in");
  if (head.text === "case" && inAt >= 0) {
    scan.inCase = true;
    const first = segment[inAt + 1];
    if (first) {
      scan.patterns.add(first);
    }
  }
}

function scanDoubleBracket(
  segment: readonly RawWord[],
  scan: PatternScan,
): void {
  let afterComparison = false;
  for (const word of segment) {
    if (word.text === "[[" || word.text === "]]") {
      scan.inDoubleBracket = word.text === "[[";
      afterComparison = false;
    } else if (scan.inDoubleBracket) {
      if (afterComparison || word.text === "*") {
        scan.patterns.add(word);
      }
      afterComparison = COMPARISON.has(word.text);
    }
  }
}

function scanTool(segment: readonly RawWord[], scan: PatternScan): void {
  const { name, args } = commandOf(segment.map((word) => word.text));
  const argWords = segment.slice(segment.length - args.length);
  const isGitGrep = name === "git" && args[0] === "grep";
  const tool = isGitGrep ? "grep" : name;
  const words = isGitGrep ? argWords.slice(1) : argWords;
  if (PATTERN_TOOLS.has(tool)) {
    const pattern = patternOf(words);
    if (pattern) {
      scan.patterns.add(pattern);
    }
  }
  if (tool === "[" || tool === "test") {
    for (const word of words) {
      if (word.text === "*") {
        scan.patterns.add(word);
      }
    }
  }
}

function patternWords(segments: readonly RawWord[][]): Set<RawWord> {
  const scan: PatternScan = {
    patterns: new Set(),
    inCase: false,
    inDoubleBracket: false,
  };
  for (const segment of segments) {
    scanCase(segment, scan);
    scanDoubleBracket(segment, scan);
    scanTool(segment, scan);
  }
  return scan.patterns;
}

export async function bareGlob(
  command: string,
  ctx: GuardContext,
): Promise<Finding> {
  const text = shellText(command).replace(/\$?\(\([^)]*\)\)/g, "");
  const segments = rawSegments(text);
  const patterns = patternWords(segments);
  const globs = globsIn(segments, ctx.cwd, text.includes("("), patterns);
  const matched = await Promise.all(
    globs.map((glob) => matches(ctx, glob.word.text, glob.directory)),
  );
  const unmatched = globs.find((_glob, index) => !matched[index])?.word;
  return unmatched
    ? warn(
        "bare-glob",
        `${unmatched.text} is an unquoted glob; zsh fails the whole command with "no matches found" when it matches no file. ` +
          `Instead, quote it ('${unmatched.text}') unless it must expand, and check that it matches.`,
      )
    : null;
}
