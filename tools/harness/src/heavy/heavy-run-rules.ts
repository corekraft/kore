import { basename } from "node:path";
import { ASSIGNMENT, commandAt, isLeadingPrefix } from "./command-word.js";

const HARNESS_SCRIPT = /(^|\/)harness(\.mjs|\.sh)?$/;
const NAMES_HARNESS = /^harness([<>&|]|$)/;
const NAMES_HEAVY_RUN = /^heavy-run([<>&|]|$)/;

function launchesHere(segment: readonly string[], at: number): boolean {
  return (
    HARNESS_SCRIPT.test(segment[at] ?? "") &&
    segment[at + 1] === "harness" &&
    segment[at + 2] === "heavy-run"
  );
}

function commandStart(segment: readonly string[]): number | undefined {
  const headAt = commandAt(segment);
  return headAt !== undefined && segment.slice(0, headAt).every(isLeadingPrefix)
    ? headAt
    : undefined;
}

export function launchAt(segment: readonly string[]): number | undefined {
  const headAt = commandStart(segment);
  if (headAt === undefined) {
    return undefined;
  }
  if (launchesHere(segment, headAt)) {
    return headAt;
  }
  if (
    basename(segment[headAt] ?? "") === "node" &&
    launchesHere(segment, headAt + 1)
  ) {
    return headAt + 1;
  }
  return HARNESS_SCRIPT.test(segment[headAt] ?? "") &&
    segment[headAt + 1] === "help" &&
    segment[headAt + 2] === "harness" &&
    segment[headAt + 3] === "heavy-run"
    ? headAt + 2
    : undefined;
}

function namesHeavyRun(segment: readonly string[]): boolean {
  return (
    segment.some((word) => NAMES_HEAVY_RUN.test(word)) &&
    segment.some((word) => NAMES_HARNESS.test(word))
  );
}

export function formRefusal(segment: readonly string[]): string | undefined {
  return namesHeavyRun(segment) && launchAt(segment) === undefined
    ? PROGRAM_IN_FRONT
    : undefined;
}

export function heavyRunTail(segment: readonly string[]): string[] | undefined {
  const at = launchAt(segment);
  if (at === undefined || segment[at + 3] !== "--") {
    return undefined;
  }
  return segment.slice(at + 4);
}

export function heavyRunJudged(
  segment: readonly string[],
): string[] | undefined {
  const at = launchAt(segment);
  const tail = heavyRunTail(segment);
  if (at === undefined || tail === undefined) {
    return undefined;
  }
  return [
    ...segment.slice(0, at).filter((word) => ASSIGNMENT.test(word)),
    ...tail,
  ];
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

const PROGRAM_IN_FRONT =
  "Start the heavy run itself, without another program in front. " +
  "The one form is `<the heavy run command in full> -- <command>`, with redirects only after the command. " +
  "Put a text that only names this command in quotes.";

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
  const start = commandAt(words);
  const argv = start === undefined ? [] : words.slice(start);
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
