import { resolve } from "node:path";
import { commandAt } from "../heavy/index.js";
import type { OpenSegment } from "./guard-shell.js";

const FOLDER_WORDS = new Set(["cd", "pushd", "popd", "source"]);
const GROUPING = /[(){}!]+/;

function commandName(words: readonly string[]): string | undefined {
  const at = commandAt(words);
  return at === undefined
    ? undefined
    : (words[at] ?? "").replace(/^[(){}!]+/, "");
}

function readsFolder(words: readonly string[]): boolean {
  const changes =
    words.some((word) =>
      word.split(GROUPING).some((piece) => FOLDER_WORDS.has(piece)),
    ) || commandName(words) === ".";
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
  const at = commandAt(segment.words);
  const args = at === undefined ? [] : segment.words.slice(at + 1);
  const path = args[0];
  return commandName(segment.words) === "cd" &&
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
