import { basename, isAbsolute, relative, resolve } from "node:path";
import { readMayRun, reportShell, unquotedReport } from "./guard-role-allow.js";
import { leavesWorktree, READS, type Place } from "./guard-role-delivery.js";
import { expand, mergesPr, withSubstitutions } from "./guard-role-merge.js";
import {
  HARNESS,
  redirectTargets,
  setsEnvironment,
  WRITE_TOOLS,
} from "./guard-role-writes.js";
import { commandOf } from "./guard-shell.js";
import { block, type Finding } from "./guard-verdict.js";

const READ_HARNESS = [...READS, "session report"];

const PAGE_COMMANDS = [
  ["decision", "page", "check"],
  ["decision", "page", "render"],
  ["decision", "page", "publish"],
];

const SCRATCHPAD = ["/tmp/", "/private/tmp/"];
const REPORT_FILE = /^\.kore\/report\/decision-page-\d+\.(?:json|html)$/;
const SHELL_WORD = /[$`*?[\]{}~\\"']/;
const WRAPPERS = new Set(["sudo", "env", "time", "command", "nohup", "exec"]);

function within(root: string, dir: string): boolean {
  const from = relative(root, dir);
  return from === "" || (!from.startsWith("..") && !isAbsolute(from));
}

function pageTarget(path: string, dir: string, root: string): boolean {
  if (SHELL_WORD.test(path)) {
    return false;
  }
  const full = resolve(dir, path);
  return (
    SCRATCHPAD.some((tmp) => full.startsWith(tmp)) ||
    REPORT_FILE.test(relative(root, full))
  );
}

const only = (shown: string): Finding =>
  block(
    "role-page-only",
    `${shown} is not a command the decision-page role runs. ` +
      "Instead, run `harness decision page check`, `render` or `publish` for the page, `harness session report` to finish, or a read of a file, an issue or a pull request.",
  );

const git = (shown: string): Finding =>
  block(
    "role-page-git",
    `${shown} commits, pushes, merges or changes git state, and the decision-page role may not do that: it writes only its page. ` +
      "Instead, report with `harness session report`, and the writer or the judge does the git work.",
  );

const github = (shown: string): Finding =>
  block(
    "role-page-github",
    `${shown} is a GitHub call the decision-page role may not make: it reads issues and pull requests and posts nothing by hand. ` +
      "Instead, post the page with `harness decision page publish <n> <file>`, which comments its link under the sender line.",
  );

const gated = (shown: string): Finding =>
  block(
    "role-page-gated",
    `${shown} activates a flag, records an outcome or dispatches a workflow, which is the person's call, not the decision-page role's. ` +
      "Instead, report that the page is ready, and the person runs it.",
  );

const file = (path: string): Finding =>
  block(
    "role-page-file",
    `${path} is not a file this role writes. The decision-page role writes only .kore/report/decision-page-<n>.json and .kore/report/decision-page-<n>.html in its worktree, and scratch files under /tmp. ` +
      "Instead, write the page to its JSON file with the Write tool.",
  );

const outside = (shown: string, root: string): Finding =>
  block(
    "role-worktree",
    `${shown} reaches outside this worktree (${root}), and the decision-page role works only in the worktree it was launched in. ` +
      "Instead, stay inside the worktree.",
  );

function harnessWords(line: readonly string[]): readonly string[] | undefined {
  const { name, args } = commandOf(line);
  return name === "node" && HARNESS.test(args[0] ?? "")
    ? args.slice(1)
    : undefined;
}

const isPageCommand = (words: readonly string[]): boolean =>
  PAGE_COMMANDS.some((command) =>
    command.every((word, i) => words[i] === word),
  );

const isGatedHarness = (words: readonly string[]): boolean =>
  (words[0] === "flag" && words[1] === "activate") ||
  (words[0] === "outcome" && words[1] === "record");

const isGatedGitHub = (args: readonly string[]): boolean =>
  (args[0] === "workflow" && args[1] === "run") ||
  args.some((arg) => /\/dispatches\b/.test(arg));

function renderOut(args: readonly string[]): string[] {
  return args.flatMap((arg, i) => {
    if (arg === "--out") {
      return [args[i + 1] ?? ""];
    }
    return arg.startsWith("--out=") ? [arg.slice("--out=".length)] : [];
  });
}

function writesOk(
  line: readonly string[],
  root: string,
  dir: string,
  extra: readonly string[] = [],
): Finding {
  const targets = [...redirectTargets(line), ...extra];
  const offending = targets.find((path) => !pageTarget(path, dir, root));
  return offending === undefined ? null : file(offending);
}

function pageCommand(
  line: readonly string[],
  words: readonly string[],
  root: string,
  dir: string,
  shown: string,
): Finding {
  if (line.some((word) => SHELL_WORD.test(word))) {
    return only(shown);
  }
  const out = words[2] === "render" ? renderOut(commandOf(line).args) : [];
  return writesOk(line, root, dir, out);
}

function lineFinding(
  line: readonly string[],
  root: string,
  dir: string,
): Finding {
  const { name, args } = commandOf(line);
  const shown = `\`${line.join(" ")}\``;
  if (name !== "cd" && !within(root, dir)) {
    return outside(shown, root);
  }
  if (name === "cd" && args[0] !== undefined && SHELL_WORD.test(args[0])) {
    return only(shown);
  }
  if (mergesPr(line)) {
    return git(shown);
  }
  if (name === "git") {
    return readMayRun(line, []) ? writesOk(line, root, dir) : git(shown);
  }
  if (name === "gh") {
    if (readMayRun(line, READ_HARNESS)) {
      return writesOk(line, root, dir);
    }
    return isGatedGitHub(args) ? gated(shown) : github(shown);
  }
  const words = harnessWords(line);
  if (words !== undefined && isGatedHarness(words)) {
    return gated(shown);
  }
  if (words !== undefined && isPageCommand(words)) {
    return pageCommand(line, words, root, dir, shown);
  }
  if (readMayRun(line, READ_HARNESS)) {
    return writesOk(line, root, dir);
  }
  return only(shown);
}

function checkPageBash(command: string, root: string, cwd: string): Finding {
  const hint = unquotedReport(command, READ_HARNESS);
  if (hint !== undefined) {
    return hint;
  }
  const segments = withSubstitutions(reportShell(command));
  for (const segment of segments) {
    if (setsEnvironment(segment) || WRAPPERS.has(basename(segment[0] ?? ""))) {
      return only(`\`${segment.join(" ")}\``);
    }
  }
  const lines = segments.flatMap((segment) => expand(segment));
  let dir = isAbsolute(cwd) ? cwd : root;
  for (const line of lines) {
    const finding = lineFinding(line, root, dir);
    if (finding !== null) {
      return finding;
    }
    const { name, args } = commandOf(line);
    if (name === "cd" && args[0] !== undefined && args[0] !== "-") {
      dir = resolve(dir, args[0]);
    }
  }
  const leaving = leavesWorktree(lines, root, cwd);
  return leaving === undefined
    ? null
    : outside(`\`${leaving.join(" ")}\``, root);
}

export function checkPage(
  tool: string,
  input: Record<string, unknown>,
  { root, cwd }: Place,
): Finding {
  const command = input["command"];
  if (tool === "Bash" && typeof command === "string") {
    return checkPageBash(command, root, cwd);
  }
  if (!WRITE_TOOLS.has(tool)) {
    return null;
  }
  const path = input["file_path"] ?? input["notebook_path"];
  if (typeof path === "string" && pageTarget(path, root, root)) {
    return null;
  }
  return file(typeof path === "string" ? path : "a file with no path");
}
