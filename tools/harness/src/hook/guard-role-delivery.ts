// Role bounds for the delivery roles (ADR 0078): a file tool changes a file
// only inside the role's own worktree (the judge's included, #2810), and the only merge is the
// judge's `harness judge merge`, which re-runs the precheck first (plan 11 Step 5). A
// session with no role, such as the person's, is not bound here and keeps `gh pr merge`.
// The judge's shell takes the writer's checks, with no read allowlist (#2859): a write or a cd
// that leaves the worktree is refused, and so is a merge, a push to main or a route past the ruleset.
// Only the judge's session report is read outside its quoted body, as the reporting role's is (#2835).
// The owner approved enforcing these guards on #190 and #191 (2026-11-12), so every rule blocks.
import { isAbsolute, relative, resolve } from "node:path";
import { HARNESS, writes, WRITE_TOOLS } from "./guard-role-writes.js";
import { reportShell, unquotedReport } from "./guard-role-allow.js";
import {
  mergesPr,
  runsJudgeTool,
  withSubstitutions,
} from "./guard-role-merge.js";
import { pushesByTracking, pushesToMain } from "./guard-role-push.js";
import { takesRoute, takesWriterRoute } from "./guard-role-routes.js";
import { commandOf, splitSegments } from "./guard-shell.js";
import { block, type Finding } from "./guard-verdict.js";

const noMerge = (role: string, what: string): Finding =>
  block(
    "role-no-merge",
    `${what} merges, approves or pushes to main, but the ${role} may not do that by hand: the merge tool re-runs the precheck and merges only when it passes. ` +
      "Instead, the judge approves with `harness judge approve <pr>`, then `harness judge merge <pr>`, or `harness judge send-back <pr> --reason <why> --category <category>`; every other role reports and leaves the merge to the judge.",
  );

const outsideWorktree = (what: string, root: string): Finding =>
  block(
    "role-worktree",
    `${what} reaches outside this worktree (${root}), and a delivery role works only in the worktree it was launched in. ` +
      "Instead, make the change inside the worktree, or report that it needs another piece of work.",
  );

/** An interpreter given inline code, or an editor told to work in place, which can write anything. */
export function runsInline(segment: readonly string[]): boolean {
  const { name, args } = commandOf(segment);
  return (
    (name === "node" && args.some((a) => ["-e", "--eval", "-p"].includes(a))) ||
    (/^python3?$/.test(name) && args.includes("-c")) ||
    (name === "perl" && args.some((a) => /^-\w*[eEip]/.test(a))) ||
    (name === "ruby" && args.includes("-e")) ||
    (/^g?awk$/.test(name) &&
      args.some((a) => a === "inplace" || a === "--in-place"))
  );
}

/** Reads every role here may run: each prints or checks, and none writes a file. */
const READS = [
  "plan active",
  "idea list",
  "idea show",
  "flow report",
  "ledger list",
  "guardrail status",
  "flag audit",
  "skill audit",
  "session tier",
];
/**
 * The judge also runs its precheck, which reads GitHub and appends one event to the
 * shared ledger, `judge diff`, which only reads a PR's diff, and the approve, merge and send-back tools, which write only through gh and that
 * same ledger (never a path of its choosing).
 */
const JUDGE_HARNESS = [
  ...READS,
  "judge precheck",
  "judge diff",
  "judge approve",
  "judge merge",
  "judge send-back",
  "session notify",
  "session report",
];

/** The harness commands each delivery role may run; any other role gets the reads. */
const HARNESS_BY_ROLE: Record<string, readonly string[]> = {
  judge: JUDGE_HARNESS,
};
const harnessFor = (role: string): readonly string[] =>
  HARNESS_BY_ROLE[role] ?? READS;

const SCRATCH = ["/tmp/", "/private/tmp/", "/var/folders/", "/dev/"];
/**
 * Paths in a word: an absolute or home path that starts the word or follows a character no
 * path holds (`=`, `>`, `(`, a quote), and any `..` segment. A slash inside a word (`feat/x`
 * in a branch name) does not start a path, so an ordinary branch push is not read as an
 * absolute one.
 */
const ABSOLUTE = /(?:^|[^\w.@~/-])((?:~|\/)[\w.@~/-]*)/g;
const PARENT = /[\w.@~/-]*\.\.[\w.@~/-]*/g;

/** The paths a word names. */
function pathsIn(word: string): string[] {
  const text = word.replace(/^(?:\d*>>?|&>>?)/, "");
  return [
    ...[...text.matchAll(ABSOLUTE)].flatMap((m) => (m[1] ? [m[1]] : [])),
    ...(text.match(PARENT) ?? []).filter((p) => p.split("/").includes("..")),
  ];
}

/** Whether a path, read from the directory `dir` the command runs in, is outside the worktree and not scratch space in tmp. */
function outside(root: string, path: string, dir: string = root): boolean {
  if (path.startsWith("~")) {
    return true;
  }
  const full = resolve(dir, path);
  const from = relative(root, full);
  const within = from === "" || (!from.startsWith("..") && !isAbsolute(from));
  return (
    !within &&
    !SCRATCH.some((tmp) => full.startsWith(tmp) || `${full}/` === tmp)
  );
}

/** The first path in a writing command, cd or `git -C` that leaves the worktree. */
function escapes(
  segment: readonly string[],
  root: string,
  dir: string,
): string | undefined {
  const { name, args } = commandOf(segment);
  const target = name === "git" ? args[args.indexOf("-C") + 1] : args[0];
  if (
    (name === "cd" || (name === "git" && args.includes("-C"))) &&
    target !== undefined &&
    outside(root, target, dir)
  ) {
    return target;
  }
  if (!writes(segment) && !runsInline(segment)) {
    return undefined;
  }
  // A word with whitespace is text (a commit message, a `--body`), not a path, unless it is inline code.
  const inline = runsInline(segment);
  return segment
    .filter((word) => inline || !/\s/.test(word))
    .flatMap(pathsIn)
    .find((path) => outside(root, path, dir));
}

/**
 * The first segment that leaves the worktree. Relative paths resolve from the directory
 * the hook ran in, and from where an earlier cd in the same command left the shell.
 */
function leavesWorktree(
  segments: readonly (readonly string[])[],
  root: string,
  cwd: string,
): readonly string[] | undefined {
  // A relative directory would resolve against the hook process's own, so it counts as the root.
  let dir = isAbsolute(cwd) ? cwd : root;
  for (const segment of segments) {
    if (escapes(segment, root, dir) !== undefined) {
      return segment;
    }
    const { name, args } = commandOf(segment);
    if (name === "cd" && args[0] !== undefined && args[0] !== "-") {
      dir = resolve(dir, args[0]);
    }
  }
  return undefined;
}

/**
 * `reporting` is the role's kind from the registry. A reporting role's session report is read outside its quoted body
 * (#2835), and its unquoted report is refused with the quoted form to retype (#2736). Every role's shell then takes the
 * writer's checks (#2859): no read allowlist, so the judge's `harness idea new` and its substitutions pass, and a
 * write, cd or `git -C` that leaves the worktree is refused.
 */
export function checkDeliveryBash(
  role: string,
  reporting: boolean,
  command: string,
  root: string,
  cwd: string = root,
): Finding {
  const hint = reporting
    ? unquotedReport(command, harnessFor(role))
    : undefined;
  if (hint !== undefined) {
    return hint;
  }
  const shell = reporting ? reportShell(command) : command;
  const segments = splitSegments(shell);
  // A command substituted into another still runs, so the merge checks read it too.
  const merging = withSubstitutions(shell).find(
    (s) =>
      mergesPr(s) ||
      pushesToMain(s) ||
      takesRoute(s) ||
      takesWriterRoute(s) ||
      pushesByTracking(s, root),
  );
  if (merging !== undefined) {
    return noMerge(role, `\`${merging.join(" ")}\``);
  }
  const judging = segments.find((s) => runsJudgeTool(s, HARNESS));
  if (judging !== undefined && role !== "judge") {
    return noMerge(role, `\`${judging.join(" ")}\``);
  }
  // A reporting role's raw pane send (`herdr pane send-text`, `send-keys`) is no longer refused here. It was refused
  // as role-read-only by useNotify, which #2770 (e) removes, and the writer's path refuses none either. role-hc-raw
  // covers raw hc input only (decision on #2859). Do not re-add the refusal.
  const leaving = leavesWorktree(segments, root, cwd);
  return leaving === undefined
    ? null
    : outsideWorktree(`\`${leaving.join(" ")}\``, root);
}

/** Where a tool call runs: the worktree root and the directory the hook ran in. */
export interface Place {
  readonly root: string;
  readonly cwd: string;
}

/** `reporting` is the role's kind from the registry (see checkDeliveryBash). */
export function checkDelivery(
  role: string,
  reporting: boolean,
  tool: string,
  input: Record<string, unknown>,
  { root, cwd }: Place,
): Finding {
  if (tool === "Bash" && typeof input["command"] === "string") {
    return checkDeliveryBash(role, reporting, input["command"], root, cwd);
  }
  if (!WRITE_TOOLS.has(tool)) {
    return null;
  }
  // Every delivery role's file tools take the writer's path: inside the worktree is allowed, outside is refused (#2810).
  const path = input["file_path"] ?? input["notebook_path"];
  return typeof path === "string" && outside(root, path)
    ? outsideWorktree(tool, root)
    : null;
}
