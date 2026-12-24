import { isAbsolute, relative, resolve } from "node:path";
import { writes, WRITE_TOOLS } from "./guard-role-writes.js";
import { reportShell, unquotedReport } from "./guard-role-allow.js";
import { judgingSegment, mergingSegment } from "./guard-role-merging.js";
import { withoutDataHeredocs } from "./guard-role-heredoc.js";
import { commandOf, type OpenSegment, splitSegments } from "./guard-shell.js";
import {
  endsWithUrl,
  isScriptWord,
  pathsIn,
  withoutAssignments,
  withoutSedScript,
} from "./guard-role-reach.js";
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

function reachedWords(
  segment: readonly string[],
  name: string,
  args: readonly string[],
  root: string,
): string[] {
  const head = segment.slice(0, segment.length - args.length);
  return [
    ...withoutAssignments(head, root),
    ...(name === "sed" ? withoutSedScript(args) : args),
  ];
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
  const words = reachedWords(segment, name, args, root);
  return words
    .flatMap((word, at) =>
      inline || !/\s/.test(word)
        ? pathsIn(word, dir, inline && isScriptWord(word, words[at - 1] ?? ""))
        : [],
    )
    .find((path) => outside(root, path, dir));
}

const FOLDER_WORDS = new Set(["cd", "pushd", "popd", "source", "."]);
const GROUPING = /[(){}!]+/;

function readsFolder(words: readonly string[]): boolean {
  const changes = words.some((word) =>
    word.split(GROUPING).some((piece) => FOLDER_WORDS.has(piece)),
  );
  const envChdir =
    words.some((word) => /(^|\/)env$/.test(word)) &&
    words.some(
      (word) =>
        word === "-C" || word === "--chdir" || word.startsWith("--chdir="),
    );
  return changes || envChdir;
}

function commandPart(segment: OpenSegment, heavy: boolean): string[] {
  const dashes = segment.words.indexOf("--");
  return heavy && dashes >= 0
    ? segment.words.slice(0, dashes + 1)
    : segment.words;
}

function plainFolder(segment: OpenSegment | undefined): string | undefined {
  if (segment === undefined || segment.grouped === true) {
    return undefined;
  }
  const { name, args } = commandOf(segment.words);
  const path = args[0];
  return name === "cd" &&
    args.length === 1 &&
    path !== undefined &&
    !path.startsWith("-") &&
    !segment.open.some((flag) => flag)
    ? path
    : undefined;
}

export function heavyFolders(
  start: string,
  segments: readonly OpenSegment[],
  heavy: readonly boolean[],
): string[][] | undefined {
  const reads = segments.map((segment, at) =>
    readsFolder(commandPart(segment, heavy[at] === true)),
  );
  const [first, second] = segments;
  const path = plainFolder(first);
  const formed =
    first?.andFollows === true &&
    second !== undefined &&
    heavy[1] === true &&
    second.grouped !== true &&
    reads.slice(1).every((read) => !read);
  if (path === undefined || !formed) {
    return reads.some((read) => read)
      ? undefined
      : segments.map((_, at) => (heavy[at] === true ? [start] : []));
  }
  const moved = resolve(start, path);
  const chainEnd = segments.findIndex(
    (segment, at) => at > 0 && segment.andFollows !== true,
  );
  const end = chainEnd < 0 ? segments.length - 1 : chainEnd;
  return segments.map((_, at) => {
    if (heavy[at] !== true) {
      return [];
    }
    return at <= end ? [moved] : [start, moved];
  });
}
function leavesWorktree(
  segments: readonly (readonly string[])[],
  root: string,
  cwd: string,
): readonly string[] | undefined {
  let dir = isAbsolute(cwd) ? cwd : root;
  let urlEnded = false;
  for (const segment of segments) {
    const { name, args } = commandOf(segment);
    const command =
      name === "" ? "" : segment[segment.length - args.length - 1];
    if (
      escapes(segment, root, dir) !== undefined ||
      (urlEnded &&
        command !== undefined &&
        command !== "" &&
        outside(root, command, dir))
    ) {
      return segment;
    }
    urlEnded = (writes(segment) || runsInline(segment)) && endsWithUrl(segment);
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
  const merging = mergingSegment(shell, root);
  if (merging !== undefined) {
    return noMerge(role, `\`${merging.join(" ")}\``);
  }
  const judging = judgingSegment(segments);
  if (judging !== undefined && role !== "judge") {
    return noMerge(role, `\`${judging.join(" ")}\``);
  }
  const leaving = leavesWorktree(
    splitSegments(withoutDataHeredocs(shell)),
    root,
    cwd,
  );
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
