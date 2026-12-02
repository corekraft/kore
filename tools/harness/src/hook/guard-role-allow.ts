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

const hasShortO = (args: readonly string[]): boolean =>
  args.some((arg) => /^-[a-zA-Z]*o/.test(arg));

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

const sendsToPane = (args: readonly string[]): boolean => {
  const at = args.indexOf("session");
  return (
    at !== -1 &&
    args[at + 1] === "send" &&
    args.some((arg) => arg === "--pane" || arg.startsWith("--pane="))
  );
};

const gitWrites = (args: readonly string[]): boolean =>
  args.some(
    (arg) =>
      /^--(ou|op|ext(-|$)|exec-path|tex|config-env|git-dir|work-tree|namespace)/.test(
        arg,
      ) || arg.startsWith("-O"),
  );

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

const cdMayRun = (args: readonly string[]): boolean =>
  args.length <= 1 && args.every((arg) => !arg.startsWith("-"));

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

const retroScanMayRun = (name: string, args: readonly string[]): boolean =>
  name === "node" &&
  HARNESS.test(args[0] ?? "") &&
  args[1] === "hook" &&
  args[2] === "retro-scan" &&
  !args.some((arg) => arg === "--ledger" || arg.startsWith("--ledger="));

export const HC_READS: readonly string[] = ["get", "ls", "read", "wait"];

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
const HELP_WORD = /^[a-z][\w-]*$/;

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

const gitMayRun = (args: readonly string[]): boolean =>
  (READER_GIT.includes(args.find((arg) => !arg.startsWith("-")) ?? "") ||
    gitReadMayRun(args)) &&
  !gitWrites(args);

const lookupMayRun = (
  segment: readonly string[],
  name: string,
  args: readonly string[],
): boolean =>
  commandLookup(segment) ||
  (name === "which" && whichMayRun(args)) ||
  harnessHelp(name, args);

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

export function readMayRun(
  segment: readonly string[],
  harness: readonly string[],
  hc: readonly string[] = [],
): boolean {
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

export function unquotedReport(
  command: string,
  harness: readonly string[],
): Finding | undefined {
  const opener = unquotedOpener(command);
  return opener !== undefined && harness.includes(opener.harness)
    ? unquotedTag(opener.command, opener.tag)
    : undefined;
}

export function reportShell(command: string): string {
  return shellOutsideBodies(command);
}
