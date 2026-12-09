const ABSOLUTE = /(?:^|[^\w.@~/*-])((?:~|\/)[\w.@~/-]*)/g;
const PARENT = /[\w.@~/-]*\.\.[\w.@~/-]*/g;
const REDIRECT_PREFIX = /^(?:\d*>>?|&>>?)/;
const URL_WITH_HOST =
  /[A-Za-z][A-Za-z0-9+.-]*(?::[A-Za-z0-9+.-]+)*:\/\/(?!\/)[^\s'"`<>()|;&]*/g;
const SCHEME_RELATIVE_URL =
  /(?<=\()\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:\/[^\s'"`<>()|;&]*)?/g;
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
const SPLIT_ON_SLASH = /\.split\((["'])\/\1\)/g;
const OWN_HOME = /^\/(?:home|Users)\/[^/]+/;
const MISE_JAVA = "/.local/share/mise/installs/java/";
const JAVA_VERSION = /^[A-Za-z0-9._+-]+$/;
const CLIMBS = /(?:^|\/)\.\.(?:\/|$)/;

const ARROW_TEST =
  /(\w+|\(\w+\)|\(\[\w+\]\))\s*=>\s*\/(?:[^/\\\n]|\\.)+\/[dgimsuvy]*\.test\((\w+)\)(?=\))/g;
const MATCH_CALL = /\.match\(\/(?:[^/\\\n]|\\.)+\/[dgimsuvy]*\)/g;

function insideString(text: string, end: number): boolean {
  let quote: string | null = null;
  for (let i = 0; i < end; i++) {
    const char = text[i] ?? "";
    if (char === "\\") {
      i++;
    } else if (quote === null && "'\"`".includes(char)) {
      quote = char;
    } else if (char === quote) {
      quote = null;
    }
  }
  return quote !== null;
}

function cutOutsideStrings(
  text: string,
  pattern: RegExp,
  accepts: (match: RegExpMatchArray) => boolean = () => true,
): string {
  let out = "";
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (!insideString(text, at) && accepts(match)) {
      out += `${text.slice(from, at)} `;
      from = at + match[0].length;
    }
  }
  return out + text.slice(from);
}

const testsItsArgument = (match: RegExpMatchArray): boolean =>
  (match[1] ?? "").replaceAll(/\W/g, "") === match[2];

export function withoutRegexTests(text: string): string {
  return cutOutsideStrings(
    cutOutsideStrings(text, ARROW_TEST, testsItsArgument),
    MATCH_CALL,
  );
}

export const isScriptWord = (word: string, previous: string): boolean =>
  /\s/.test(word) || SCRIPT_FLAG.test(previous);

const keepsClimb = (url: string): string => (CLIMBS.test(url) ? url : " ");

const withoutUrls = (text: string): string =>
  text
    .replaceAll(URL_WITH_HOST, (url) =>
      /^file:/i.test(url) ? url : keepsClimb(url),
    )
    .replaceAll(SCHEME_RELATIVE_URL, keepsClimb);

export const endsWithUrl = (words: readonly string[]): boolean => {
  const last = words.at(-1) ?? "";
  return withoutUrls(last) !== last;
};

export function pathsIn(word: string, dir: string, script: boolean): string[] {
  const text = withoutUrls(
    (script
      ? cutOutsideStrings(withoutRegexTests(word), SPLIT_ON_SLASH).replaceAll(
          "\\/",
          "/",
        )
      : word
    )
      .replace(REDIRECT_PREFIX, "")
      .replaceAll(WORKING_DIRECTORY, dir),
  ).replaceAll(CLOSING_TAG, " ");
  const absolute = [...text.matchAll(ABSOLUTE)].flatMap((m) =>
    m[1] ? [m[1]] : [],
  );
  const parents = (text.match(PARENT) ?? []).filter((path) =>
    path.split("/").includes(".."),
  );
  return [...absolute, ...parents];
}

function ownJavaHome(word: string, root: string): boolean {
  const home = OWN_HOME.exec(root)?.[0];
  const prefix = `JAVA_HOME=${home}${MISE_JAVA}`;
  const version = word.slice(prefix.length);
  return (
    home !== undefined &&
    word.startsWith(prefix) &&
    JAVA_VERSION.test(version) &&
    !version.includes("..")
  );
}

export function withoutAssignments(
  segment: readonly string[],
  root: string,
): string[] {
  const lead = segment.findIndex((word) => !ASSIGNMENT.test(word));
  const end = lead < 0 ? segment.length : lead;
  return [
    ...segment
      .slice(0, end)
      .filter(
        (word) =>
          GIT_ASSIGNMENT.test(word) ||
          (pathsIn(word, "", false).length > 0 && !ownJavaHome(word, root)),
      ),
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
