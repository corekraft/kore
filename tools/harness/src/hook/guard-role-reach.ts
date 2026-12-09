const ABSOLUTE = /(?:^|[^\w.@~/*-])((?:~|\/)[\w.@~/-]*)/g;
const PARENT = /[\w.@~/-]*\.\.[\w.@~/-]*/g;
const REDIRECT_PREFIX = /^(?:\d*>>?|&>>?)/;
const URL_WITH_HOST =
  /[A-Za-z][A-Za-z0-9+.-]*(?::[A-Za-z0-9+.-]+)*:\/\/(?!\/)[^\s'"`<>()]*/g;
const SCHEME_RELATIVE_URL =
  /(?<![\w:/.~@-])\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:\/[^\s'"`<>()]*)?/g;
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

const components = (path: string): number =>
  path.split("/").filter((part) => part !== "").length;

export const isScriptWord = (word: string, previous: string): boolean =>
  /\s/.test(word) || SCRIPT_FLAG.test(previous);

export function pathsIn(word: string, dir: string, script: boolean): string[] {
  const text = (script ? word.replaceAll("\\/", " ") : word)
    .replace(REDIRECT_PREFIX, "")
    .replaceAll(WORKING_DIRECTORY, dir)
    .replaceAll(URL_WITH_HOST, (url) => (/^file:/i.test(url) ? url : " "))
    .replaceAll(SCHEME_RELATIVE_URL, " ")
    .replaceAll(CLOSING_TAG, " ");
  const absolute = [...text.matchAll(ABSOLUTE)]
    .flatMap((m) => (m[1] ? [m[1]] : []))
    .filter((path) => !script || path.startsWith("~") || components(path) > 1);
  const parents = (text.match(PARENT) ?? []).filter((path) =>
    path.split("/").includes(".."),
  );
  return [...absolute, ...parents];
}

export function withoutAssignments(segment: readonly string[]): string[] {
  const lead = segment.findIndex((word) => !ASSIGNMENT.test(word));
  const end = lead < 0 ? segment.length : lead;
  return [
    ...segment.slice(0, end).filter((word) => GIT_ASSIGNMENT.test(word)),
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

function receivesData(line: string, at: number): boolean {
  const head = line.slice(0, at);
  const call = head.split(/&&|\|\||;|\|/).pop() ?? "";
  const first = call
    .trim()
    .split(/\s+/)
    .find((word) => !ASSIGNMENT.test(word));
  const tail = line.slice(at).replace(HEREDOC, "");
  return (
    first !== undefined && DATA_RECEIVERS.has(first) && !tail.includes("|")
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
    if (end > i) {
      i = end;
    }
  }
  return kept.join("\n");
}
