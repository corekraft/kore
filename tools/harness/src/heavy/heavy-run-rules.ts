import { basename } from "node:path";

export const HEAVY_LOCK_WAIT_SECONDS = 3600;
export const HEAVY_LOCK_NAME = "heavy.lock";
export const HELD_MARK = "KORE_HEAVY_LOCK_HELD";
export const EXIT_USAGE = 64;
export const EXIT_REFUSED = 77;
export const EXIT_NOT_RUN = 75;

const HARNESS_SCRIPT = /(^|\/)harness(\.mjs|\.sh)?$/;

const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const SHELL_KEYWORDS = new Set([
  "then",
  "do",
  "else",
  "elif",
  "if",
  "while",
  "until",
  "!",
  "{",
]);

function launchesHere(segment: readonly string[], at: number): boolean {
  return (
    HARNESS_SCRIPT.test(segment[at] ?? "") &&
    segment[at + 1] === "harness" &&
    segment[at + 2] === "heavy-run"
  );
}

function runsAProgram(word: string): boolean {
  return (
    word === "mise" ||
    word === "node" ||
    RUNS_OTHER_PROGRAMS.has(word) ||
    PACKAGE_RUNNERS.has(word) ||
    PACKAGE_RUNNER_ALONE.has(word)
  );
}

export function launchAt(segment: readonly string[]): number | undefined {
  const headAt = segment.findIndex(
    (word) => !ASSIGNMENT.test(word) && !SHELL_KEYWORDS.has(word),
  );
  const head = basename(segment[headAt] ?? "");
  if (headAt < 0 || !(runsAProgram(head) || launchesHere(segment, headAt))) {
    return undefined;
  }
  const at = segment.findIndex((_, index) => launchesHere(segment, index));
  return at < 0 ? undefined : at;
}

export function heavyRunTail(segment: readonly string[]): string[] | undefined {
  const at = launchAt(segment);
  if (at === undefined) {
    return undefined;
  }
  const args = segment.slice(at + 3);
  const separator = args.indexOf("--");
  return separator < 0 ? undefined : args.slice(separator + 1);
}

const RUNS_OTHER_PROGRAMS = new Set([
  "env",
  "sh",
  "bash",
  "zsh",
  "dash",
  "ksh",
  "fish",
  "eval",
  "builtin",
  "command",
  "exec",
  "nohup",
  "time",
  "sudo",
  "doas",
  "su",
  "xargs",
  "timeout",
  "nice",
  "ionice",
  "setsid",
  "stdbuf",
  "watch",
  "parallel",
  "chroot",
  "busybox",
  "flock",
  "script",
  "nsenter",
  "unshare",
]);
const MISE_RUNS_PROGRAM = new Set(["exec", "x"]);
const PACKAGE_RUNNERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const PACKAGE_RUNS_PROGRAM = new Set(["exec", "x", "dlx"]);
const PACKAGE_RUNNER_ALONE = new Set(["npx", "bunx"]);
const FIND_RUNS_OR_DELETES = new Set([
  "-delete",
  "-exec",
  "-execdir",
  "-ok",
  "-okdir",
]);
const FIND_WRITES = new Set(["-fls", "-fprint", "-fprint0", "-fprintf"]);
const FIND_RUNS_OR_WRITES = new Set([...FIND_RUNS_OR_DELETES, ...FIND_WRITES]);

const instead = (program: string): string =>
  `${program} runs another program, so the check cannot see what that program does. ` +
  "Instead, run the program itself after `--`, with its arguments, and leave out the wrapper.";

function packageRunnerRefusal(
  name: string,
  argv: readonly string[],
): string | undefined {
  if (PACKAGE_RUNNER_ALONE.has(name)) {
    return instead(name);
  }
  const stop = argv.indexOf("--");
  const options = argv.slice(1, stop < 0 ? argv.length : stop);
  const sub = options.find((word) => PACKAGE_RUNS_PROGRAM.has(word));
  if (PACKAGE_RUNNERS.has(name) && sub !== undefined) {
    return instead(`${name} ${sub}`);
  }
  return undefined;
}

export function wrapperRefusal(words: readonly string[]): string | undefined {
  const start = words.findIndex((word) => !ASSIGNMENT.test(word));
  const argv = start < 0 ? [] : words.slice(start);
  const name = basename(argv[0] ?? "");
  if (RUNS_OTHER_PROGRAMS.has(name)) {
    return instead(name);
  }
  if (name === "mise") {
    const runner = argv.slice(1).find((word) => MISE_RUNS_PROGRAM.has(word));
    if (runner !== undefined) {
      return instead(`mise ${runner}`);
    }
  }
  const packaged = packageRunnerRefusal(name, argv);
  if (packaged !== undefined) {
    return packaged;
  }
  const flag = argv.find((word) => FIND_RUNS_OR_WRITES.has(word));
  if (name === "find" && flag !== undefined) {
    return findMessage(flag);
  }
  return undefined;
}

function findMessage(flag: string): string {
  return FIND_WRITES.has(flag)
    ? `find with ${flag} writes a file that the check does not see. ` +
        `Instead, run find without ${flag} and redirect find's output to a file in the worktree, in its own command.`
    : `find with ${flag} can change files that the check does not see. ` +
        "Instead, list the files with find, and run the change on that list in its own command.";
}

export function openExpansionRefusal(
  words: readonly string[],
  open: readonly boolean[],
): string | undefined {
  const at = open.findIndex((flag) => flag);
  if (at < 0) {
    return undefined;
  }
  return (
    `\`${words[at] ?? ""}\` has a shell expansion, so the check cannot see the word it becomes. ` +
    "Instead, write the value out in the command, such as the path itself."
  );
}

const PLAIN_WORD = /^[\w@%+=:,./-]+$/;

export function joinWords(words: readonly string[]): string {
  return words
    .map((word) =>
      PLAIN_WORD.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`,
    )
    .join(" ");
}

export function lockFolderOf(home: string): string {
  return `${home}/lanes`;
}
