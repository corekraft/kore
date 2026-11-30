// The read-only command allowlist the reader and judge share:
// read utilities, read-only git and gh verbs, find without its writing actions, and the
// harness commands each role names. Anything not listed here is refused, so a form the
// blocklist never thought of (`awk system()`, `find -exec`, `git -c alias`) cannot write.
import {
  commandLookup,
  gitReadMayRun,
  whichMayRun,
} from "./guard-role-reads.js";
import {
  bareAssignment,
  HARNESS,
  harnessAllowed,
} from "./guard-role-writes.js";
import { commandOf } from "./guard-shell.js";
import { shellOutsideBodies, unquotedOpener } from "./guard-heredoc.js";
import { unquotedTag } from "./guard-heredoc-tag.js";
import { type Finding } from "./guard-verdict.js";

const PR_READS = ["view", "list", "status", "checks"];
const ISSUE_READS = ["view", "list", "status"];

const READ_UTILITIES = new Set([
  "cat",
  "head",
  "tail",
  "ls",
  "grep",
  "rg",
  "wc",
  "cut",
  "paste",
  "tr",
  "uniq",
  "sort",
  "diff",
  "stat",
  "file",
  "tree",
  "basename",
  "dirname",
  "jq",
  "date",
  "echo",
  "pwd",
]);

/** Short-option clusters such as -o and -ro: -o names an output file for sort and tree. */
const hasShortO = (args: readonly string[]): boolean =>
  args.some((arg) => /^-[a-zA-Z]*o/.test(arg));

/** A read utility's options that write a file or run a program. */
function utilityMayRun(name: string, args: readonly string[]): boolean {
  switch (name) {
    case "sort":
      return !(hasShortO(args) || args.some((arg) => /^--(ou|com)/.test(arg)));
    case "tree":
      return !(
        hasShortO(args) ||
        args.some((arg) => arg.startsWith("--ou") || /^-[a-zA-Z]*R/.test(arg))
      );
    case "date":
      return !args.some((arg) => /^-[a-zA-Z]*s|^--s/.test(arg));
    case "rg":
      return !args.some(
        (arg) =>
          arg === "--pre" ||
          arg.startsWith("--pre=") ||
          arg === "--hostname-bin" ||
          arg.startsWith("--hostname-bin="),
      );
    case "file":
      return !args.some(
        (arg) => /^-[a-zA-Z]*C/.test(arg) || arg === "--compile",
      );
    case "uniq": {
      // `uniq [INPUT [OUTPUT]]`: a second positional word names a file to write. A lone `-`
      // is a positional (standard input), and every word after `--` is positional too.
      const end = args.indexOf("--");
      const options = end === -1 ? args : args.slice(0, end);
      const after = end === -1 ? [] : args.slice(end + 1);
      const positional =
        options.filter((arg) => arg === "-" || !arg.startsWith("-")).length +
        after.length;
      return positional <= 1;
    }
    default:
      return true;
  }
}

/** A `session send` aimed at a pane (--pane) writes into that pane, so no read-only role may run it. */
const sendsToPane = (args: readonly string[]): boolean => {
  const at = args.indexOf("session");
  return (
    at !== -1 &&
    args[at + 1] === "send" &&
    args.some((arg) => arg === "--pane" || arg.startsWith("--pane="))
  );
};

/** Options that make a read-only `git` verb write a file or run a program. */
const gitWrites = (args: readonly string[]): boolean =>
  args.some(
    // git accepts any unambiguous prefix of a long option, so match prefixes.
    (arg) =>
      /^--(ou|op|ext(-|$)|exec-path|tex|config-env|git-dir|work-tree|namespace)/.test(
        arg,
      ) || arg.startsWith("-O"),
  );

/** The read-only `gh` verbs a bounded role may run; `patches` also allows output that shows code. */
export function ghMayRun(args: readonly string[], patches: boolean): boolean {
  const [group, verb] = args;
  return (
    (group === "issue" && ISSUE_READS.includes(verb ?? "")) ||
    (group === "label" && verb === "list") ||
    (group === "pr" && PR_READS.includes(verb ?? "")) ||
    (patches && group === "pr" && verb === "diff")
  );
}

const READER_GIT = [
  "log",
  "status",
  "show",
  "diff",
  "blame",
  "ls-files",
  "grep",
  "rev-parse",
];

/** `sed -n` with print scripts joined by `;` (or one printing substitution) and file names only: each print is an optional line, line range or regex address (a backslash escapes a slash in it), then `p`. No `-i`, no `w`, `W`, `e` or `r` command or flag, no option after the script (GNU sed reads options after it). */
const SED_PRINT =
  /^(?:(?:\d+|\$)(?:,(?:\d+|\$))?|\/(?:\\.|[^/\\\n])*\/)?p(?:;(?:(?:\d+|\$)(?:,(?:\d+|\$))?|\/(?:\\.|[^/\\\n])*\/)?p)*$/;
const SED_SUBSTITUTE =
  /^s([^\\\n\w\s])(?:\\.|(?!\1)[^\\\n])*\1(?:\\.|(?!\1)[^\\\n])*\1[gp]*$/;
function sedMayRun(args: readonly string[]): boolean {
  const [flag, script, ...files] = args;
  return (
    flag === "-n" &&
    script !== undefined &&
    (SED_PRINT.test(script) || SED_SUBSTITUTE.test(script)) &&
    files.every((file) => !file.startsWith("-"))
  );
}

/** `cd` with at most one path: it changes directory and nothing else. */
const cdMayRun = (args: readonly string[]): boolean =>
  args.length <= 1 && args.every((arg) => !arg.startsWith("-"));

/** awk's program may not run a command, read one, or write a file; options that load a program file or edit in place are refused. */
const AWK_RUNS = /system|getline|[>|]/;
function awkMayRun(args: readonly string[]): boolean {
  let index = 0;
  let arg = args[index] ?? "";
  while (arg.startsWith("-")) {
    if (arg === "-F" || arg === "-v") {
      index += 2;
    } else if (/^-[Fv]./.test(arg)) {
      index += 1;
    } else {
      return false;
    }
    arg = args[index] ?? "";
  }
  const program = args[index];
  return program !== undefined && !AWK_RUNS.test(program);
}

/** `harness hook retro-scan` reads the transcripts and prints counts; a `--ledger` option would name a file to append to. */
const retroScanMayRun = (name: string, args: readonly string[]): boolean =>
  name === "node" &&
  HARNESS.test(args[0] ?? "") &&
  args[1] === "hook" &&
  args[2] === "retro-scan" &&
  !args.some((arg) => arg === "--ledger" || arg.startsWith("--ledger="));

/** The hc reads a read-only role may run (plan 16, Step 4): none changes a terminal. The judge is given none. */
export const HC_READS: readonly string[] = ["get", "ls", "read", "wait"];

/** `hc --help` and `hc <read> ...`: an hc read from the list the role is given. Any other hc command, a write included, is refused. */
const hcMayRun = (
  name: string,
  args: readonly string[],
  reads: readonly string[],
): boolean =>
  name === "hc" &&
  reads.length > 0 &&
  (reads.includes(args[0] ?? "") ||
    (args.length === 1 && (args[0] === "--help" || args[0] === "-h")));

const HELP_FLAG = new Set(["--help", "-h"]);
/** A domain or command word: lowercase, with no option, path or quote. */
const HELP_WORD = /^[a-z][\w-]*$/;

/**
 * `harness [<domain> [<command>]] --help|-h [--json]`: the bundle, at most two plain words, then one help flag, and
 * `--json` only after it. Help reads nothing and writes nothing, so every role may ask for it at each level (#1802).
 * Any other word after the help flag, or a second flag, is not a help request.
 */
export const harnessHelp = (name: string, args: readonly string[]): boolean => {
  if (name !== "node" || !HARNESS.test(args[0] ?? "")) {
    return false;
  }
  const tail = args.slice(1);
  const end =
    tail[tail.length - 1] === "--json" ? tail.length - 1 : tail.length;
  const words = tail.slice(0, end);
  const help = words[words.length - 1] ?? "";
  const plain = words.slice(0, -1);
  return (
    HELP_FLAG.has(help) &&
    plain.length <= 2 &&
    plain.every((word) => HELP_WORD.test(word))
  );
};

/** A read-only git verb, or one of the four git reads of the seven, with no option that writes or runs code. */
const gitMayRun = (args: readonly string[]): boolean =>
  (READER_GIT.includes(args.find((arg) => !arg.startsWith("-")) ?? "") ||
    gitReadMayRun(args)) &&
  !gitWrites(args);

/** The lookups that run nothing: `command -v` (read from the segment, since `command` is a wrapper commandOf skips), `which` and `harness --help`. */
const lookupMayRun = (
  segment: readonly string[],
  name: string,
  args: readonly string[],
): boolean =>
  commandLookup(segment) ||
  (name === "which" && whichMayRun(args)) ||
  harnessHelp(name, args);

/** The read-only commands the checks above do not cover: lookups, allowlisted harness and hc reads, read utilities, and the cd, sed and awk forms. */
const otherReadMayRun = (
  segment: readonly string[],
  name: string,
  args: readonly string[],
  harness: readonly string[],
  hc: readonly string[],
): boolean =>
  lookupMayRun(segment, name, args) ||
  harnessAllowed(name, args, harness) ||
  hcMayRun(name, args, hc) ||
  retroScanMayRun(name, args) ||
  (name === "gh" && ghMayRun(args, true)) ||
  (READ_UTILITIES.has(name) && utilityMayRun(name, args)) ||
  (name === "cd" && cdMayRun(args)) ||
  (name === "sed" && sedMayRun(args)) ||
  (name === "awk" && awkMayRun(args));

/** What a read-only role's shell may run (the reader and judge share it): read utilities, queries and allowlisted harness commands; find may not delete, execute or write. */
export function readMayRun(
  segment: readonly string[],
  harness: readonly string[],
  hc: readonly string[] = [],
): boolean {
  // A lone NAME=value runs no command; a write on the same line is refused by writes(), not here.
  if (bareAssignment(segment)) {
    return true;
  }
  const { name, args } = commandOf(segment);
  if (name === "find") {
    return !args.some((arg) =>
      [
        "-delete",
        "-exec",
        "-execdir",
        "-ok",
        "-okdir",
        "-fprint",
        "-fprint0",
        "-fprintf",
        "-fls",
      ].includes(arg),
    );
  }
  if (name === "git") {
    return gitMayRun(args);
  }
  return (
    !sendsToPane(args) && otherReadMayRun(segment, name, args, harness, hc)
  );
}

/**
 * The refusal for a session report or decision post, which a reporting role runs with its heredoc tag unquoted (#2736), when
 * the role's harness list names that command; undefined otherwise. The shell expands an unquoted body, so the refusal names
 * the quoted form to retype.
 */
export function unquotedReport(
  command: string,
  harness: readonly string[],
): Finding | undefined {
  const opener = unquotedOpener(command);
  return opener !== undefined && harness.includes(opener.harness)
    ? unquotedTag(opener.command, opener.tag)
    : undefined;
}

/**
 * The shell a reporting role's checks read (#2835): a session report or decision post with its heredoc tag quoted has a body
 * that is data, so the shell is the command outside that body. Any other command is read whole.
 */
export function reportShell(command: string): string {
  return shellOutsideBodies(command);
}
