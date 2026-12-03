import { basename } from "node:path";
import { commandLookup } from "./guard-role-reads.js";
import { commandOf } from "./guard-shell.js";

export const WRITE_TOOLS = new Set(["Write", "Edit", "NotebookEdit"]);

const WRITERS = new Set([
  "tee",
  "cp",
  "mv",
  "rm",
  "rmdir",
  "mkdir",
  "touch",
  "chmod",
  "chown",
  "ln",
  "truncate",
  "dd",
  "install",
]);
const WRITING_GIT = new Set([
  "add",
  "commit",
  "push",
  "apply",
  "am",
  "checkout",
  "switch",
  "restore",
  "reset",
  "merge",
  "rebase",
  "cherry-pick",
  "revert",
  "stash",
  "clean",
  "rm",
  "mv",
  "worktree",
  "tag",
  "branch",
]);
const WRITING_GH = new Set(["merge", "close", "edit", "checkout"]);

export const WORKING_READS: readonly string[] = [
  "cat",
  "head",
  "tail",
  "ls",
  "grep",
  "rg",
  "wc",
  "sort",
  "diff",
  "tree",
  "jq",
  "stat",
  "file",
  "git log",
  "git status",
  "git show",
  "git diff",
  "git blame",
  "git ls-files",
  "git grep",
  "git rev-parse",
  "gh pr view",
  "gh pr list",
  "gh pr checks",
  "gh pr diff",
  "gh issue view",
  "gh issue list",
  "gh label list",
  "node skills/bin/harness.mjs plan active",
  "node skills/bin/harness.mjs idea list",
  "node skills/bin/harness.mjs idea show",
  "node skills/bin/harness.mjs flow report",
  "node skills/bin/harness.mjs ledger list",
];

const FD_OPERATOR = /^(?:\d*>[>|]?|&>>?|\d*<>)$/;
const harmless = (target: string | undefined): boolean =>
  target === "/dev/null" || target === "&1" || target === "&2";

export const redirectTargets = (segment: readonly string[]): string[] =>
  segment.flatMap((word, index) => {
    const target = FD_OPERATOR.test(word)
      ? segment[index + 1]
      : /^(?:\d*>[>|]?|&>>?|\d*<>)(.+)$/.exec(word)?.[1];
    return target === undefined || harmless(target) ? [] : [target];
  });

export const withoutRedirects = (segment: readonly string[]): string[] =>
  segment.filter(
    (word, index) =>
      !FD_OPERATOR.test(word) &&
      !/^(?:\d*>[>|]?|&>>?|\d*<>)./.test(word) &&
      !FD_OPERATOR.test(segment[index - 1] ?? ""),
  );

const redirectsToFile = (segment: readonly string[]): boolean =>
  redirectTargets(segment).length > 0;

export function writes(segment: readonly string[]): boolean {
  const { name, args } = commandOf(segment);
  const verb = args.find((arg) => !arg.startsWith("-"));
  return (
    redirectsToFile(segment) ||
    WRITERS.has(name) ||
    (name === "sed" && args.some((arg) => /^-\w*i/.test(arg))) ||
    (name === "git" && verb !== undefined && WRITING_GIT.has(verb)) ||
    (name === "gh" &&
      args[0] === "pr" &&
      args[1] !== undefined &&
      WRITING_GH.has(args[1]))
  );
}

export const PREFIXED =
  /^(?:[A-Za-z_][A-Za-z0-9_]*=|(?:sudo|env|time|command|nohup|exec)$)/;

export const setsEnvironment = (segment: readonly string[]): boolean =>
  (PREFIXED.test(segment[0] ?? "") &&
    !bareAssignment(segment) &&
    !commandLookup(segment)) ||
  changesShell(segment);

const SHELL_STATE = new Set([
  "export",
  "declare",
  "typeset",
  "readonly",
  "local",
  "set",
  "unset",
  "alias",
  "source",
  ".",
]);

export const changesShell = (segment: readonly string[]): boolean =>
  SHELL_STATE.has(segment[0] ?? "");

const ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=/;
const STEERING =
  /^(?:GIT_|PATH$|IFS$|HOME$|XDG_|ENV$|BASH|SHELL|ZDOTDIR$|PAGER$|MANPAGER$|LESS|EDITOR$|VISUAL$|CDPATH$|PROMPT_COMMAND$|PS4$|KORE_|HC_|LD_|DYLD_|NODE_|PERL|PYTHON|RUBY)/;

export const bareAssignment = (segment: readonly string[]): boolean => {
  const words = withoutRedirects(segment);
  const name = ASSIGNMENT.exec(words[0] ?? "")?.[1];
  return words.length === 1 && name !== undefined && !STEERING.test(name);
};

export const SUBSTITUTION = /\$\(|`|<\(|>\(/;

const RUNS_OTHERS = new Set([
  "eval",
  "builtin",
  "bash",
  "sh",
  "zsh",
  "dash",
  "ksh",
  "fish",
  "xargs",
  "timeout",
  "nice",
  "ionice",
  "setsid",
  "stdbuf",
  "watch",
  "parallel",
  "doas",
  "su",
  "chroot",
]);

const CONSTRUCT_WORDS = new Set([
  "if",
  "then",
  "elif",
  "else",
  "fi",
  "for",
  "while",
  "until",
  "do",
  "done",
  "case",
  "esac",
  "select",
  "function",
  "!",
  "[[",
  "coproc",
]);

export const wrapsCommands = (segment: readonly string[]): boolean => {
  const first = segment[0] ?? "";
  return (
    /^[({]/.test(first) ||
    RUNS_OTHERS.has(basename(first)) ||
    CONSTRUCT_WORDS.has(first)
  );
};

export const HARNESS = /^(\.\/)?skills\/bin\/harness\.mjs$/;
const INTERPRETER = /^(?:node|bash|sh|zsh|dash|ksh)$/;
const HELP_FLAGS = new Set(["--help", "-h"]);

export function bundleHelpRequest(line: readonly string[]): boolean {
  const { name, args } = commandOf(line);
  const interpreted = INTERPRETER.test(name);
  const invoked = interpreted
    ? (args[0] ?? "")
    : (line[line.length - args.length - 1] ?? "");
  const words = interpreted ? args.slice(1) : args;
  return (
    HARNESS.test(invoked) &&
    words.length === 3 &&
    HELP_FLAGS.has(words[2] ?? "")
  );
}
const namesLedger = (args: readonly string[]): boolean =>
  args.some((arg) => arg === "--ledger" || arg.startsWith("--ledger="));

export const harnessAllowed = (
  name: string,
  args: readonly string[],
  allowed: readonly string[],
): boolean =>
  name === "node" &&
  HARNESS.test(args[0] ?? "") &&
  !namesLedger(args) &&
  allowed.includes(`${args[1] ?? ""} ${args[2] ?? ""}`);

export const harnessStatus = (name: string, args: readonly string[]): boolean =>
  name === "node" &&
  HARNESS.test(args[0] ?? "") &&
  args[1] === "status" &&
  args.length <= 3 &&
  (args[2] === undefined || args[2] === "--json");

export function notifiesFinish(segment: readonly string[]): boolean {
  const { name, args } = commandOf(segment);
  const [path, group, verb, pane, flag, outcome, ...rest] = args;
  return (
    name === "node" &&
    HARNESS.test(path ?? "") &&
    group === "session" &&
    verb === "notify" &&
    /^[\w:]+$/.test(pane ?? "") &&
    flag === "--outcome" &&
    (outcome === "done" || outcome === "blocked") &&
    rest.length === 0
  );
}

export function sendsToPane(segment: readonly string[]): boolean {
  const { name, args } = commandOf(segment);
  return (
    name === "herdr" &&
    args[0] === "pane" &&
    (args[1] === "send-text" || args[1] === "send-keys")
  );
}

export function removal(
  line: readonly string[],
): { sources: string[]; destination?: string } | undefined {
  const { name, args } = commandOf(line);
  const [verb = "", ...rest] = args;
  if (name === "rm") {
    return { sources: args.filter((word) => word !== "-f") };
  }
  if (name !== "git" || !["mv", "rm"].includes(verb)) {
    return undefined;
  }
  return verb === "rm"
    ? { sources: rest }
    : { sources: rest.slice(0, -1), destination: rest.at(-1) ?? "-" };
}
