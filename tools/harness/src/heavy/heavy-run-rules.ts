import { basename } from "node:path";

export const HEAVY_LOCK_WAIT_SECONDS = 3600;
export const HEAVY_LOCK_NAME = "heavy.lock";
export const HELD_MARK = "KORE_HEAVY_LOCK_HELD";
export const EXIT_USAGE = 64;
export const EXIT_REFUSED = 77;
export const EXIT_NOT_RUN = 75;

const HARNESS_SCRIPT = /(^|\/)harness(\.mjs)?$/;

const ASSIGNMENT = /^[A-Za-z_]\w*=/;

function launchesHere(segment: readonly string[], at: number): boolean {
  return (
    HARNESS_SCRIPT.test(segment[at] ?? "") &&
    segment[at + 1] === "harness" &&
    segment[at + 2] === "heavy-run"
  );
}

function runsAProgram(word: string): boolean {
  return word === "mise" || word === "node" || RUNS_OTHER_PROGRAMS.has(word);
}

function launchIndex(segment: readonly string[]): number | undefined {
  const headAt = segment.findIndex((word) => !ASSIGNMENT.test(word));
  const head = segment[headAt] ?? "";
  if (headAt < 0 || !(runsAProgram(head) || launchesHere(segment, headAt))) {
    return undefined;
  }
  const at = segment.findIndex((_, index) => launchesHere(segment, index));
  return at < 0 ? undefined : at;
}

export function heavyRunTail(segment: readonly string[]): string[] | undefined {
  const at = launchIndex(segment);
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
const FIND_RUNS_OR_DELETES = new Set([
  "-delete",
  "-exec",
  "-execdir",
  "-ok",
  "-okdir",
]);

const instead = (program: string): string =>
  `${program} runs another program, so the check cannot see what that program does. ` +
  "Instead, run the program itself after `--`, with its arguments, and leave out the wrapper.";

export function wrapperRefusal(argv: readonly string[]): string | undefined {
  const [first = ""] = argv;
  const name = basename(first);
  if (RUNS_OTHER_PROGRAMS.has(name)) {
    return instead(name);
  }
  if (name === "mise") {
    const runner = argv.slice(1).find((word) => MISE_RUNS_PROGRAM.has(word));
    if (runner !== undefined) {
      return instead(`mise ${runner}`);
    }
  }
  if (name === "find" && argv.some((word) => FIND_RUNS_OR_DELETES.has(word))) {
    return (
      "find with -delete, -exec or -ok can change files that the check does not see. " +
      "Instead, list the files with find, and run the change on that list in its own command."
    );
  }
  return undefined;
}

const EXPANDED_WORD = /[$`*?[\]{}]|^~|^[A-Za-z_]\w*=(.*:)?~/;

function expansionMessage(word: string): string {
  return (
    `\`${word}\` has a shell expansion, so the check cannot see the word it becomes. ` +
    "Instead, write the value out in the command, such as the path itself."
  );
}

export function expansionRefusal(argv: readonly string[]): string | undefined {
  const word = argv.find((text) => EXPANDED_WORD.test(text));
  return word === undefined ? undefined : expansionMessage(word);
}

export function openExpansionRefusal(
  words: readonly string[],
  open: readonly boolean[],
): string | undefined {
  const at = open.findIndex((flag) => flag);
  return at < 0 ? undefined : expansionMessage(words[at] ?? "");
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
