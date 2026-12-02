const NAME = /^[\w@{}^~:./+=,%-]+$/;
const isName = (word: string): boolean =>
  NAME.test(word) && !word.startsWith("-");

function mergeBaseMayRun(args: readonly string[]): boolean {
  const option = args[0]?.startsWith("-") === true ? args[0] : undefined;
  const revs = option === undefined ? args : args.slice(1);
  return (
    (option === undefined ||
      option === "--all" ||
      option === "--is-ancestor") &&
    revs.length >= 2 &&
    (option !== "--is-ancestor" || revs.length === 2) &&
    revs.every(isName)
  );
}

const catFileMayRun = ([mode, object, ...rest]: readonly string[]): boolean =>
  ["-t", "-s", "-e", "-p"].includes(mode ?? "") &&
  object !== undefined &&
  isName(object) &&
  rest.length === 0;

const LS_TREE_OPTIONS = new Set([
  "-r",
  "-d",
  "-t",
  "-l",
  "-z",
  "--long",
  "--name-only",
  "--name-status",
  "--full-name",
  "--full-tree",
]);

function lsTreeMayRun(args: readonly string[]): boolean {
  const options = args.findIndex((arg) => !arg.startsWith("-"));
  const [tree, ...paths] = options === -1 ? [] : args.slice(options);
  const separator = paths[0] === "--" ? 1 : 0;
  return (
    options !== -1 &&
    args.slice(0, options).every((arg) => LS_TREE_OPTIONS.has(arg)) &&
    tree !== undefined &&
    isName(tree) &&
    paths
      .slice(separator)
      .every((path) => path !== "--" && (separator === 1 || isName(path)))
  );
}

const LS_REMOTE_OPTIONS = new Set([
  "--heads",
  "--tags",
  "--refs",
  "-q",
  "--quiet",
  "--symref",
]);
const REMOTE = /^(?:[A-Za-z0-9][\w.-]*|https?:\/\/[A-Za-z0-9][\w.@:/-]*)$/;

function lsRemoteMayRun(args: readonly string[]): boolean {
  const options = args.findIndex((arg) => !arg.startsWith("-"));
  const [remote, ...patterns] = options === -1 ? [] : args.slice(options);
  return (
    options !== -1 &&
    args.slice(0, options).every((arg) => LS_REMOTE_OPTIONS.has(arg)) &&
    remote !== undefined &&
    REMOTE.test(remote) &&
    patterns.every(isName)
  );
}

export function gitReadMayRun(args: readonly string[]): boolean {
  const [verb, ...rest] = args;
  switch (verb) {
    case "merge-base":
      return mergeBaseMayRun(rest);
    case "cat-file":
      return catFileMayRun(rest);
    case "ls-tree":
      return lsTreeMayRun(rest);
    case "ls-remote":
      return lsRemoteMayRun(rest);
    default:
      return false;
  }
}

const PROGRAM = /^\w[\w.+@-]*$/;

export const whichMayRun = (args: readonly string[]): boolean => {
  const names = args[0] === "-a" ? args.slice(1) : args;
  return names.length > 0 && names.every((word) => PROGRAM.test(word));
};

export const commandLookup = (segment: readonly string[]): boolean =>
  segment[0] === "command" &&
  segment[1] === "-v" &&
  segment.length > 2 &&
  segment.slice(2).every((word) => PROGRAM.test(word));
