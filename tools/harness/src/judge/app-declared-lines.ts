import { unclosedCommentAt } from "./app-declared-source.js";

export const FULL_ANNOTATION = /^\s*@[\w.:]+(?:\((?:[^()]|\([^()]*\))*\))?\s*$/;
export const PACKAGE = /^\s*package\s/;
const CLOSING = /^}/;
const OPENERS = "([{";
const CLOSERS = ")]}";
const QUOTED_TEXT = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g;
const BODY_FRAMEWORK =
  /@(Component|Service|Repository|Controller|RestController|Configuration|ControllerAdvice|RestControllerAdvice)\b/;

export interface LineUnit {
  declared: number | undefined;
  start: number;
  end: number;
  subject: string;
}

export const startsAbove = (line: string): boolean =>
  FULL_ANNOTATION.test(line) || line.trim() === "";

function bracketDepth(line: string): number {
  let depth = 0;
  for (const ch of line.replace(QUOTED_TEXT, "")) {
    if (OPENERS.includes(ch)) {
      depth += 1;
    } else if (CLOSERS.includes(ch)) {
      depth -= 1;
    }
  }
  return depth;
}

export function unitEnd(
  lines: readonly string[],
  declared: number,
  nextStart: number,
): number {
  if (bracketDepth(lines[declared - 1] ?? "") <= 0) {
    return declared;
  }
  for (let line = declared + 1; line < nextStart; line += 1) {
    if (CLOSING.test(lines[line - 1] ?? "")) {
      return line;
    }
  }
  return nextStart - 1;
}

const cannotReadLine = (path: string, line: number): string =>
  `${path}:${line}: the app flag rule cannot read this line as a declaration; write the annotation on its own line above the class, or move this code to its own pull request`;

const unclosedComment = (path: string, line: number): string =>
  `${path}:${line}: a block comment starts here and does not end, so the app flag rule cannot read the code after it. Close the comment, then rerun the precheck`;

const bodyFramework = (
  path: string,
  line: number,
  annotation: string,
  subject: string,
): string =>
  `${path}:${line}: @${annotation} sits in the body of ${subject}, and the framework loads it on its own. Move it into its own gated class, then rerun the precheck`;

function gapRefusals(
  path: string,
  lines: readonly string[],
  units: readonly LineUnit[],
): string[] {
  const inDeclared = (line: number): boolean =>
    units.some(
      (unit) =>
        unit.declared !== undefined && unit.start <= line && line <= unit.end,
    );
  return lines.flatMap((text, index) => {
    const line = index + 1;
    const allowed =
      text.trim() === "" ||
      PACKAGE.test(text) ||
      FULL_ANNOTATION.test(text) ||
      inDeclared(line);
    return allowed ? [] : [cannotReadLine(path, line)];
  });
}

function bodyRefusals(
  path: string,
  lines: readonly string[],
  units: readonly LineUnit[],
): string[] {
  return units.flatMap((unit) => {
    if (unit.declared === undefined) {
      return [];
    }
    const found: string[] = [];
    for (let line = unit.declared + 1; line <= unit.end; line += 1) {
      const match = BODY_FRAMEWORK.exec(lines[line - 1] ?? "");
      if (match !== null) {
        found.push(bodyFramework(path, line, match[1] ?? "", unit.subject));
      }
    }
    return found;
  });
}

export function lineRefusals(
  path: string,
  text: string,
  lines: readonly string[],
  units: readonly LineUnit[],
): string[] {
  const unclosed = unclosedCommentAt(text);
  return [
    ...(unclosed === undefined ? [] : [unclosedComment(path, unclosed)]),
    ...gapRefusals(path, lines, units),
    ...bodyRefusals(path, lines, units),
  ];
}
