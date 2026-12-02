const REGEX_AFTER_WORD = new Set([
  "await",
  "case",
  "delete",
  "do",
  "else",
  "in",
  "instanceof",
  "new",
  "of",
  "return",
  "throw",
  "typeof",
  "void",
  "yield",
]);

interface State {
  inBlock: boolean;
  inTemplate: boolean;
  last: string;
}

const isWord = (token: string): boolean => /^[\w$]/.test(token);

export function codeLineCount(source: string): number {
  const state: State = { inBlock: false, inTemplate: false, last: "" };
  let count = 0;
  for (const line of source.split("\n")) {
    if (line.trim() !== "" && readLine(line, state)) {
      count += 1;
    }
  }
  return count;
}

function readLine(line: string, state: State): boolean {
  let code = false;
  let at = 0;
  while (at < line.length) {
    if (state.inBlock) {
      const close = line.indexOf("*/", at);
      if (close === -1) {
        return code;
      }
      state.inBlock = false;
      at = close + 2;
    } else if (state.inTemplate) {
      code = true;
      at = skipTemplate(line, at, state);
    } else {
      const ch = line.charAt(at);
      const next = line.charAt(at + 1);
      if (/\s/.test(ch)) {
        at += 1;
      } else if (ch === "/" && next === "/") {
        return code;
      } else if (ch === "/" && next === "*") {
        state.inBlock = true;
        at += 2;
      } else {
        code = true;
        at = readToken(line, at, state);
      }
    }
  }
  return code;
}

function readToken(line: string, at: number, state: State): number {
  const ch = line.charAt(at);
  if (ch === '"' || ch === "'") {
    state.last = "value";
    return skipQuoted(line, at, ch);
  }
  if (ch === "`") {
    state.inTemplate = true;
    state.last = "value";
    return at + 1;
  }
  if (ch === "/" && regexStarts(state.last)) {
    state.last = "value";
    return skipRegex(line, at);
  }
  if (isWord(ch)) {
    let end = at;
    while (end < line.length && isWord(line.charAt(end))) {
      end += 1;
    }
    state.last = line.slice(at, end);
    return end;
  }
  state.last = ch;
  return at + 1;
}

function regexStarts(last: string): boolean {
  if (last === "") {
    return true;
  }
  if (isWord(last)) {
    return REGEX_AFTER_WORD.has(last);
  }
  return !")]}".includes(last);
}

function skipQuoted(line: string, at: number, quote: string): number {
  let j = at + 1;
  while (j < line.length) {
    const c = line.charAt(j);
    if (c === "\\") {
      j += 2;
    } else if (c === quote) {
      return j + 1;
    } else {
      j += 1;
    }
  }
  return line.length;
}

function skipRegex(line: string, at: number): number {
  let inClass = false;
  let j = at + 1;
  while (j < line.length) {
    const c = line.charAt(j);
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (inClass) {
      inClass = c !== "]";
    } else if (c === "[") {
      inClass = true;
    } else if (c === "/") {
      return j + 1;
    }
    j += 1;
  }
  return line.length;
}

function skipTemplate(line: string, at: number, state: State): number {
  let j = at;
  while (j < line.length) {
    const c = line.charAt(j);
    if (c === "\\") {
      j += 2;
    } else if (c === "`") {
      state.inTemplate = false;
      return j + 1;
    } else {
      j += 1;
    }
  }
  return line.length;
}
