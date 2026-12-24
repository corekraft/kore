import { basename } from "node:path";
import { harnessHelp } from "./guard-role-allow.js";
import { commandOf, splitSegments } from "./guard-shell.js";
import { singleQuotedAt } from "./guard-shell-words.js";

const WRAPPERS = new Set(["sudo", "env", "time", "command", "nohup", "exec"]);
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
export const MAIN = "main";
const MAX_DEPTH = 5;
const WRAPPER_VALUED: Record<string, ReadonlySet<string>> = {
  env: new Set(["-u", "-C", "-S", "--unset", "--chdir"]),
  sudo: new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-R", "-T", "-U"]),
  time: new Set(["-f", "-o", "--format", "--output"]),
  exec: new Set(["-a"]),
};
const XARGS_VALUED = new Set(["-I", "-n", "-P", "-L", "-s", "-E", "-d", "-a"]);

export const isDash = (word: string | undefined): boolean =>
  word !== undefined && word.startsWith("-");

function unwrapped(segment: readonly string[]): string[] {
  let rest = [...segment];
  for (;;) {
    const word = rest[0] ?? "";
    const wrapper = WRAPPERS.has(basename(word));
    if (!wrapper && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) {
      return rest;
    }
    rest = rest.slice(1);
    const valued = WRAPPER_VALUED[basename(word)] ?? new Set<string>();
    while (wrapper && isDash(rest[0])) {
      rest = rest.slice(valued.has(rest[0] ?? "") ? 2 : 1);
    }
  }
}

function shellScript(args: readonly string[]): string | undefined {
  const at = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/.test(arg));
  return at < 0 ? undefined : args[at + 1];
}

function xargsCommand(args: readonly string[]): string[] {
  let at = 0;
  while (isDash(args[at])) {
    at += XARGS_VALUED.has(args[at] ?? "") ? 2 : 1;
  }
  return args.slice(at);
}

export function expand(segment: readonly string[], depth = 0): string[][] {
  const rest = unwrapped(segment);
  const name = basename(rest[0] ?? "");
  const args = rest.slice(1);
  const inner = (words: readonly string[]): string[][] =>
    words.length === 0 || depth >= MAX_DEPTH ? [] : expand(words, depth + 1);
  let script: string | undefined;
  if (SHELLS.has(name)) {
    script = shellScript(args);
  } else if (name === "eval") {
    script = args.join(" ");
  }
  if (script !== undefined) {
    return [rest, ...splitSegments(script).flatMap(inner)];
  }
  return name === "xargs" ? [rest, ...inner(xargsCommand(args))] : [rest];
}

export function substituted(command: string, unquotedOnly = false): string[] {
  const found: string[] = [];
  const quoted = unquotedOnly ? singleQuotedAt(command) : [];
  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (quoted[i] === true) {
      continue;
    }
    if (char === "`") {
      const close = command.indexOf("`", i + 1);
      const end = close < 0 ? command.length : close;
      const inner = command.slice(i + 1, end);
      found.push(inner, ...substituted(inner, unquotedOnly));
      i = end;
    } else if ("$<>".includes(char ?? "") && command[i + 1] === "(") {
      let depth = 1;
      let j = i + 2;
      while (j < command.length && depth > 0) {
        if (command[j] === "(") {
          depth++;
        } else if (command[j] === ")") {
          depth--;
        }
        j++;
      }
      const inner = command.slice(i + 2, depth === 0 ? j - 1 : j);
      found.push(inner, ...substituted(inner, unquotedOnly));
      i = j - 1;
    }
  }
  return found;
}

export const withSubstitutions = (command: string): string[][] =>
  [command, ...substituted(command)].flatMap(splitSegments);

const MERGE_API =
  /\/pulls\/\d+\/(merge|reviews)\b|\/merges\b|\/merge-upstream\b/;
const MERGE_MUTATION =
  /mergePullRequest|addPullRequestReview|submitPullRequestReview|enablePullRequestAutoMerge/i;

const withoutRepo = (args: readonly string[]): string[] =>
  args.flatMap((arg, i) =>
    ["-R", "--repo"].includes(args[i - 1] ?? "") ||
    ["-R", "--repo"].includes(arg) ||
    arg.startsWith("--repo=")
      ? []
      : [arg],
  );

function graphqlMerges(args: readonly string[]): boolean {
  return (
    args[0] === "api" &&
    args[1] === "graphql" &&
    (args.some((arg) => MERGE_MUTATION.test(arg)) ||
      args.some((arg) => /(^|=)@/.test(arg)) ||
      args.includes("--input"))
  );
}

function ghMerges(line: readonly string[]): boolean {
  const { name, args } = commandOf(line);
  if (name !== "gh") {
    return false;
  }
  const plain = withoutRepo(args);
  return (
    (plain[0] === "pr" && ["merge", "review"].includes(plain[1] ?? "")) ||
    (args[0] === "api" && args.some((arg) => MERGE_API.test(arg))) ||
    graphqlMerges(args)
  );
}

export const mergesPr = (segment: readonly string[]): boolean =>
  expand(segment).some(ghMerges);

const JUDGE_SCRIPTS = new Set(["harness.mjs", "harness.sh"]);
const NODE_VALUED =
  /^(?:-r|--require|--import|--loader|--experimental-loader|-C|--conditions)$/;
const TIMEOUT_VALUED = /^(?:-s|-k|--signal|--kill-after)$/;
const NICE_VALUED = /^(?:-n|--adjustment)$/;
const MISE_RUNS = new Set(["exec", "x"]);
const LAUNCHERS = new Set(["node", "bash", "sh", "zsh", "dash", "ksh"]);

function afterOptions(
  words: readonly string[],
  valued: RegExp,
): readonly string[] {
  let at = 0;
  while (isDash(words[at])) {
    at += valued.test(words[at] ?? "") ? 2 : 1;
  }
  return words.slice(at);
}

function afterMiseExec(words: readonly string[]): readonly string[] {
  const dashes = words.indexOf("--");
  if (dashes >= 0) {
    return words.slice(dashes + 1);
  }
  let at = 0;
  while (isDash(words[at]) || (words[at] ?? "").includes("@")) {
    at++;
  }
  return words.slice(at);
}

function behindWrapper(words: readonly string[]): readonly string[] {
  const name = basename(words[0] ?? "");
  if (name === "mise") {
    return MISE_RUNS.has(words[1] ?? "")
      ? afterMiseExec(words.slice(2))
      : words;
  }
  if (name === "timeout" || name === "nice") {
    const rest = afterOptions(
      words.slice(1),
      name === "timeout" ? TIMEOUT_VALUED : NICE_VALUED,
    );
    return name === "timeout" ? rest.slice(1) : rest;
  }
  return words;
}

function judgeLines(segment: readonly string[]): string[][] {
  return expand(segment).flatMap((line) => {
    const rest = behindWrapper(line);
    return rest === line ? [line] : judgeLines(rest);
  });
}

function judgeArgs(command: readonly string[]): readonly string[] | undefined {
  const name = basename(command[0] ?? "");
  if (name === "harness") {
    return command.slice(1);
  }
  if (LAUNCHERS.has(name)) {
    const rest = afterOptions(command.slice(1), NODE_VALUED);
    return JUDGE_SCRIPTS.has(basename(rest[0] ?? ""))
      ? rest.slice(1)
      : undefined;
  }
  return JUDGE_SCRIPTS.has(name) ? command.slice(1) : undefined;
}

export const runsJudgeTool = (segment: readonly string[]): boolean =>
  judgeLines(segment).some((line) => {
    const judge = judgeArgs(line);
    return (
      judge !== undefined &&
      judge[0] === "judge" &&
      ["merge", "send-back", "approve"].includes(judge[1] ?? "") &&
      !harnessHelp("node", ["skills/bin/harness.mjs", ...judge])
    );
  });
