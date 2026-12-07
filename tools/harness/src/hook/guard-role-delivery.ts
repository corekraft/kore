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

export const READS = [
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

const HARNESS_BY_ROLE: Record<string, readonly string[]> = {
  judge: JUDGE_HARNESS,
};
const harnessFor = (role: string): readonly string[] =>
  HARNESS_BY_ROLE[role] ?? READS;

const SCRATCH = ["/tmp/", "/private/tmp/", "/var/folders/", "/dev/"];
const ABSOLUTE = /(?:^|[^\w.@~/-])((?:~|\/)[\w.@~/-]*)/g;
const PARENT = /[\w.@~/-]*\.\.[\w.@~/-]*/g;

function pathsIn(word: string): string[] {
  const text = word.replace(/^(?:\d*>>?|&>>?)/, "");
  return [
    ...[...text.matchAll(ABSOLUTE)].flatMap((m) => (m[1] ? [m[1]] : [])),
    ...(text.match(PARENT) ?? []).filter((p) => p.split("/").includes("..")),
  ];
}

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
  const inline = runsInline(segment);
  return segment
    .filter((word) => inline || !/\s/.test(word))
    .flatMap(pathsIn)
    .find((path) => outside(root, path, dir));
}

export function leavesWorktree(
  segments: readonly (readonly string[])[],
  root: string,
  cwd: string,
): readonly string[] | undefined {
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
  const leaving = leavesWorktree(segments, root, cwd);
  return leaving === undefined
    ? null
    : outsideWorktree(`\`${leaving.join(" ")}\``, root);
}

export interface Place {
  readonly root: string;
  readonly cwd: string;
}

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
  const path = input["file_path"] ?? input["notebook_path"];
  return typeof path === "string" && outside(root, path)
    ? outsideWorktree(tool, root)
    : null;
}
