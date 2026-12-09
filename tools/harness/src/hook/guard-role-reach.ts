const ABSOLUTE = /(?:^|[^\w.@~/*-])((?:~|\/)[\w.@~/-]*)/g;
const PARENT = /[\w.@~/-]*\.\.[\w.@~/-]*/g;
const REDIRECT_PREFIX = /^(?:\d*>>?|&>>?)/;
const URL_WITH_HOST =
  /[A-Za-z][A-Za-z0-9+.-]*(?::[A-Za-z0-9+.-]+)*:\/\/(?!\/)[^\s'"`<>()|;&]*/g;
const SCHEME_RELATIVE_URL =
  /(?<![\w:/.~@-])\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:\/[^\s'"`<>()|;&]*)?/g;
const CLOSING_TAG = /<\/[A-Za-z][\w:-]*>/g;
const WORKING_DIRECTORY = /\$\{PWD\}|\$\(pwd\)/g;
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const GIT_ASSIGNMENT = /^GIT_[A-Za-z0-9_]*=/;
const SCRIPT_FLAG = /^(?:-\w*[ecpEC]|--eval)$/;
const SED_SCRIPT_FLAG = /^(?:-[A-Za-z]*e|--expression)$/;
const SED_WRITES_OR_RUNS = /(?:^|[\s;{}!$\d/])[wWe](?=\s|\/)/;
const SED_COMMAND_LETTER = /(^|[\s;{}!$\d/])[wWe](?=\s|\/)/g;
const REDIRECT_WORD = /^(?:\d*>>?|&>>?|\d*<)/;
const BARE_OPERATOR = /^(?:\d*>>?|&>>?|\d*<)$/;
const HEREDOC = /<<(-?)\s*(['"])([A-Za-z_]\w*)\2/;
const DATA_RECEIVERS = new Set(["cat", "tee"]);
const SYSTEM_DIR = /^\/(?:usr|opt|bin|sbin|lib)(?:\/|$)/;
const TOOLCHAIN_DIR =
  /^\/(?:home|Users)\/[^/]+\/\.local\/share\/mise\/installs\//;
const REGEX_LEAD = new Set([
  "(",
  ",",
  "=",
  ":",
  "[",
  "!",
  "&",
  "|",
  "?",
  "{",
  ";",
]);
const REGEX_FLAG = /[dgimsuvy]/;
const REGEX_AFTER = /[\s)\].,;:}|&?]/;
const FD_REDIRECT = /\d*>&\S*/g;
const FILE_REDIRECT = /(?:^|[^\d])>|(?:^|\s)1>|&>/;

function regexLiteralEnd(text: string, start: number): number {
  let at = start + 1;
  let inClass = false;
  while (at < text.length) {
    const char = text[at];
    if (char === "\\") {
      at += 2;
      continue;
    }
    if (char === "\n") {
      return -1;
    }
    if (inClass) {
      inClass = char !== "]";
    } else if (char === "[") {
      inClass = true;
    } else if (char === "/") {
      break;
    }
    at++;
  }
  if (at >= text.length || at === start + 1) {
    return -1;
  }
  let end = at + 1;
  while (end < text.length && REGEX_FLAG.test(text[end] ?? "")) {
    end++;
  }
  const next = text[end];
  return next === undefined || REGEX_AFTER.test(next) ? end : -1;
}

function startsRegexLiteral(text: string, at: number): boolean {
  let back = at - 1;
  while (back >= 0 && /[ \t]/.test(text[back] ?? "")) {
    back--;
  }
  const lead = text[back];
  if (lead === ">") {
    return text[back - 1] === "=";
  }
  return lead !== undefined && REGEX_LEAD.has(lead);
}

export function withoutRegexLiterals(text: string): string {
  let kept = "";
  let at = 0;
  while (at < text.length) {
    const end =
      text[at] === "/" && startsRegexLiteral(text, at)
        ? regexLiteralEnd(text, at)
        : -1;
    if (end > at) {
      kept += " ";
      at = end;
    } else {
      kept += text[at];
      at++;
    }
  }
  return kept;
}

export const isScriptWord = (word: string, previous: string): boolean =>
  /\s/.test(word) || SCRIPT_FLAG.test(previous);

export function pathsIn(word: string, dir: string, script: boolean): string[] {
  const text = (
    script ? withoutRegexLiterals(word).replaceAll("\\/", "/") : word
  )
    .replace(REDIRECT_PREFIX, "")
    .replaceAll(WORKING_DIRECTORY, dir)
    .replaceAll(URL_WITH_HOST, (url) => (/^file:/i.test(url) ? url : " "))
    .replaceAll(SCHEME_RELATIVE_URL, " ")
    .replaceAll(CLOSING_TAG, " ");
  const absolute = [...text.matchAll(ABSOLUTE)]
    .flatMap((m) => (m[1] ? [m[1]] : []))
    .filter((path) => !script || path !== "/");
  const parents = (text.match(PARENT) ?? []).filter((path) =>
    path.split("/").includes(".."),
  );
  return [...absolute, ...parents];
}

const inTools = (path: string): boolean =>
  !path.split("/").includes("..") &&
  (SYSTEM_DIR.test(path) || TOOLCHAIN_DIR.test(path));

const namesOnlyTools = (word: string): boolean =>
  pathsIn(word, "", false).every(inTools);

export function withoutAssignments(segment: readonly string[]): string[] {
  const lead = segment.findIndex((word) => !ASSIGNMENT.test(word));
  const end = lead < 0 ? segment.length : lead;
  return [
    ...segment
      .slice(0, end)
      .filter((word) => GIT_ASSIGNMENT.test(word) || !namesOnlyTools(word)),
    ...segment.slice(end),
  ];
}

function runningScript(script: string | undefined): string[] {
  if (script === undefined || !SED_WRITES_OR_RUNS.test(script)) {
    return [];
  }
  return script
    .replaceAll(SED_COMMAND_LETTER, "$1 ")
    .split(/[\s;{}]+/)
    .filter((word) => word !== "");
}

export function withoutSedScript(args: readonly string[]): string[] {
  const kept: string[] = [];
  let scripted = false;
  for (let i = 0; i < args.length; i++) {
    const word = args[i] ?? "";
    if (SED_SCRIPT_FLAG.test(word)) {
      scripted = true;
      kept.push(word, ...runningScript(args[i + 1]));
      i++;
    } else if (word.startsWith("--expression=")) {
      scripted = true;
      kept.push(...runningScript(word));
    } else if (word === "-f" || word === "--file") {
      scripted = true;
      kept.push(word, ...args.slice(i + 1, i + 2));
      i++;
    } else if (BARE_OPERATOR.test(word)) {
      kept.push(word, ...args.slice(i + 1, i + 2));
      i++;
    } else if (word.startsWith("-") || REDIRECT_WORD.test(word)) {
      kept.push(word);
    } else if (scripted) {
      kept.push(word);
    } else {
      scripted = true;
      kept.push(...runningScript(word));
    }
  }
  return kept;
}

function dataCall(line: string, at: number) {
  const call = (
    line
      .slice(0, at)
      .split(/&&|\|\||;|\|/)
      .pop() ?? ""
  ).trim();
  const words = call.split(/\s+/);
  const first = words.findIndex((word) => !ASSIGNMENT.test(word));
  const tail = line.slice(at).replace(HEREDOC, "");
  return {
    name: words[first],
    args: [
      ...words.slice(first + 1),
      ...tail.split(/&&|\|\||;/)[0]!.split(/\s+/),
    ].filter((word) => word !== ""),
    text: `${call} ${tail}`.replace(FD_REDIRECT, " "),
    tail,
  };
}

function receivesData(line: string, at: number): boolean {
  const { name, tail } = dataCall(line, at);
  return name !== undefined && DATA_RECEIVERS.has(name) && !tail.includes("|");
}

function goesToFile(line: string, at: number): boolean {
  const { name, args, text } = dataCall(line, at);
  return (
    FILE_REDIRECT.test(text) ||
    (name === "tee" && args.some((word) => !word.startsWith("-")))
  );
}

export function withoutDataHeredocs(command: string): string {
  const lines = command.split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    kept.push(line);
    const match = HEREDOC.exec(line);
    if (match === null || !receivesData(line, match.index)) {
      continue;
    }
    const end = lines.findIndex(
      (body, at) =>
        at > i &&
        (match[1] === "-" ? body.replace(/^\t+/, "") : body) === match[3],
    );
    if (end <= i) {
      continue;
    }
    if (goesToFile(line, match.index)) {
      kept.push(...lines.slice(i + 1, end).map(withoutRegexLiterals));
      kept.push(lines[end] ?? "");
    }
    i = end;
  }
  return kept.join("\n");
}
