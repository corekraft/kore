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
const REGEX_LEAD =
  /(?:\.(?:match|matchAll|replace|replaceAll|search|test)\(|=>)\s*$/;
const REGEX_AFTER = /^(?:\.test\(|\)|,)/;
const REGEX_FLAG = /[dgimsuvy]/;
const SPLIT_ON_SLASH = /\.split\((["'])\/\1\)/g;
const OWN_HOME = /^\/(?:home|Users)\/[^/]+/;
const MISE_JAVA = "/.local/share/mise/installs/java/";
const JAVA_VERSION = /^[A-Za-z0-9._+-]+$/;
const CLIMBS = /(?:^|\/)\.\.(?:\/|$)/;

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
  return end;
}

export function withoutRegexLiterals(text: string): string {
  let kept = "";
  let quote: string | null = null;
  let at = 0;
  while (at < text.length) {
    const char = text[at] ?? "";
    if (quote !== null && char === "\\") {
      kept += text.slice(at, at + 2);
      at += 2;
      continue;
    }
    if (quote !== null || "'\"`".includes(char)) {
      quote = quote === char ? null : (quote ?? char);
      kept += char;
      at++;
      continue;
    }
    const end =
      char === "/" && REGEX_LEAD.test(kept.slice(-24))
        ? regexLiteralEnd(text, at)
        : -1;
    if (end > at && REGEX_AFTER.test(text.slice(end))) {
      kept += " ";
      at = end;
    } else {
      kept += char;
      at++;
    }
  }
  return kept;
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
      ? withoutRegexLiterals(word)
          .replaceAll(SPLIT_ON_SLASH, " ")
          .replaceAll("\\/", "/")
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
