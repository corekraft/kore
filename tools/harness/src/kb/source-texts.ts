export interface SourceText {
  readonly line: number;
  readonly text: string;
}

const ESCAPE = /\\([\s\S])/g;

function unescape(raw: string): string {
  return raw.replace(ESCAPE, (_match, char: string) =>
    char === "n" || char === "t" ? " " : char,
  );
}

function closeAt(source: string, open: number): number {
  const quote = source[open];
  let at = open + 1;
  while (at < source.length) {
    const char = source[at];
    if (char === "\\") {
      at += 2;
    } else if (char === quote || (char === "\n" && quote !== "`")) {
      return at;
    } else {
      at++;
    }
  }
  return source.length;
}

const newlines = (text: string): number => text.split("\n").length - 1;

export function sourceTexts(source: string): SourceText[] {
  const texts: SourceText[] = [];
  let line = 1;
  let at = 0;
  while (at < source.length) {
    const char = source[at];
    if (source.startsWith("//", at)) {
      const end = source.indexOf("\n", at);
      at = end === -1 ? source.length : end;
    } else if (source.startsWith("/*", at)) {
      const end = source.indexOf("*/", at + 2);
      const stop = end === -1 ? source.length : end + 2;
      line += newlines(source.slice(at, stop));
      at = stop;
    } else if (char === "'" || char === '"' || char === "`") {
      const close = closeAt(source, at);
      const raw = source.slice(at + 1, close);
      texts.push({ line, text: unescape(raw) });
      line += newlines(raw);
      at = source[close] === char ? close + 1 : close;
    } else {
      if (char === "\n") {
        line++;
      }
      at++;
    }
  }
  return texts;
}
