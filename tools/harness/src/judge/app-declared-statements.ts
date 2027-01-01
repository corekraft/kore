const OPENERS = "([{";
const CLOSERS = ")]}";
const ARRAY_OPEN = /@(?:\w+:\s*)?\[/;
const IDENTIFIER = /[\w$]/;
const DECLARATION_WORD = /^(?:class|interface|object|fun|val|var|typealias)\s/;
const ANNOTATION_END = /@[\w.:]+(?:\([^()]*\))?$/;
const CODE_END = /[\w$)]$/;
const LEADING_WORDS = new Set([
  "public",
  "private",
  "protected",
  "internal",
  "export",
  "open",
  "abstract",
  "sealed",
  "data",
  "enum",
  "annotation",
  "final",
  "static",
  "suspend",
  "inline",
  "value",
  "override",
  "const",
  "lateinit",
  "operator",
  "infix",
  "tailrec",
  "external",
  "actual",
  "expect",
  "companion",
  "inner",
  "fun",
]);
const MODIFIER_WORDS =
  "(?:(?:public|private|internal|protected|export|open|abstract|sealed|data|enum|annotation|final|static|suspend|inline|value|override|const|lateinit)\\s+)*";
const DECLARATION_OR_ANNOTATION = new RegExp(
  `^(?:@|${MODIFIER_WORDS}(?:class|interface|object|fun|val|var|typealias)\\s)`,
);

export interface StatementFindings {
  arrays: number[];
  unreadable: number[];
}

const blank = (text: string): string => text.replace(/[^\n]/g, " ");

function quotedEnd(
  text: string,
  at: number,
  quote: string,
  stopsAtNewline: boolean,
): number {
  let index = at + 1;
  while (index < text.length) {
    const ch = text.charAt(index);
    if (ch === "\\") {
      index += 2;
    } else if (ch === quote) {
      return index + 1;
    } else if (stopsAtNewline && ch === "\n") {
      return index;
    } else {
      index += 1;
    }
  }
  return text.length;
}

function literalEnd(text: string, at: number): number {
  if (text.startsWith('"""', at)) {
    const close = text.indexOf('"""', at + 3);
    return close === -1 ? text.length : close + 3;
  }
  const ch = text.charAt(at);
  return ch === "`"
    ? quotedEnd(text, at, ch, false)
    : quotedEnd(text, at, ch, true);
}

export function maskLiterals(text: string): string {
  let masked = "";
  let at = 0;
  while (at < text.length) {
    const ch = text.charAt(at);
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = literalEnd(text, at);
      masked += blank(text.slice(at, end));
      at = end;
    } else {
      masked += ch;
      at += 1;
    }
  }
  return masked;
}

const startsDeclarationAt = (line: string, at: number): boolean =>
  (at === 0 || !IDENTIFIER.test(line.charAt(at - 1))) &&
  DECLARATION_OR_ANNOTATION.test(line.slice(at));

const startsAfterCode = (line: string, at: number): boolean => {
  if (
    !DECLARATION_WORD.test(line.slice(at)) ||
    IDENTIFIER.test(line.charAt(at - 1))
  ) {
    return false;
  }
  const before = line.slice(0, at).trimEnd();
  if (!CODE_END.test(before) || ANNOTATION_END.test(before)) {
    return false;
  }
  return !LEADING_WORDS.has(/[\w$]+$/.exec(before)?.[0] ?? "");
};

export function statementFindings(text: string): StatementFindings {
  let depth = 0;
  const arrays: number[] = [];
  const unreadable = new Set<number>();
  maskLiterals(text)
    .split("\n")
    .forEach((line, index) => {
      const number = index + 1;
      if (ARRAY_OPEN.test(line)) {
        arrays.push(number);
      }
      let closedToTop = false;
      for (let at = 0; at < line.length; at += 1) {
        const ch = line.charAt(at);
        if (OPENERS.includes(ch)) {
          depth += 1;
        } else if (CLOSERS.includes(ch)) {
          const closes = depth > 0;
          depth = Math.max(0, depth - 1);
          if (ch === "}" && closes && depth === 0) {
            closedToTop = true;
          }
        } else if (depth === 0 && ch === ";") {
          if (line.slice(at + 1).trim() !== "") {
            unreadable.add(number);
          }
        } else if (
          depth === 0 &&
          closedToTop &&
          startsDeclarationAt(line, at)
        ) {
          unreadable.add(number);
        } else if (depth === 0 && startsAfterCode(line, at)) {
          unreadable.add(number);
        }
      }
    });
  return { arrays, unreadable: [...unreadable] };
}

export const arrayAnnotation = (path: string, line: number): string =>
  `${path}:${line}: this line opens an array annotation, and the app flag rule cannot read one. Write each annotation on its own line, as @Name or @Name(...), then rerun the precheck`;
