import { unclosedCommentAt, withoutComments } from "./app-declared-source.js";
import {
  arrayAnnotation,
  statementFindings,
} from "./app-declared-statements.js";

export const FULL_ANNOTATION = /^\s*@[\w.:]+(?:\((?:[^()]|\([^()]*\))*\))?\s*$/;
export const PACKAGE = /^\s*package\s/;
export const FRAMEWORK_NAMES = [
  "Component",
  "Service",
  "Repository",
  "Controller",
  "RestController",
  "Configuration",
  "ControllerAdvice",
  "RestControllerAdvice",
  "Scheduled",
  "EventListener",
  "SpringBootApplication",
  "SpringBootConfiguration",
];
const CLOSING = /^}/;
const OPENERS = "([{";
const CLOSERS = ")]}";
const QUOTED_TEXT = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g;
const BODY_FRAMEWORK =
  /@(?:\w+\.)*(Component|Service|Repository|Controller|RestController|Configuration|ControllerAdvice|RestControllerAdvice|SpringBootApplication|SpringBootConfiguration)\b|@(?:\w+:)?\[[^\]]*?\b(Component|Service|Repository|Controller|RestController|Configuration|ControllerAdvice|RestControllerAdvice|SpringBootApplication|SpringBootConfiguration)\b/;
const VALUE_TO_EQUALS =
  /^(?:(?:public|private|internal|protected|export|const|lateinit)\s+)*(?:val|var|const)\s+[A-Za-z_$][\w$]*.*=\s*$/;
const MODIFIERS =
  "(?:(?:public|private|internal|protected|export|open|abstract|sealed|data|enum|annotation|final|static|suspend|inline|value|override|const|lateinit)\\s+)*";
const DECLARATION_START = new RegExp(
  `^${MODIFIERS}(?:class\\s+[A-Za-z_$]|interface\\s+[A-Za-z_$]|object\\s+[A-Za-z_$]|fun\\s+(?:<[^>]*>\\s*)?[A-Za-z_$]|(?:val|var)\\s+[A-Za-z_$])`,
);
const IMPORT_ALIAS =
  /(?:^|;)\s*import\s+(?:`?[\w$]+`?\.)*`?([\w$]+)`?\s+as\s+`?([\w$]+)`?/g;
const TYPEALIAS =
  /\btypealias\s+`?([\w$]+)`?\s*=\s*(?:`?[\w$]+`?\.)*`?([\w$]+)`?(?![\w$])/;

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

export const continues = (line: string): boolean => VALUE_TO_EQUALS.test(line);

function continuationEnd(
  lines: readonly string[],
  declared: number,
  nextStart: number,
): number {
  let end = declared;
  for (let line = declared + 1; line < nextStart; line += 1) {
    const text = lines[line - 1] ?? "";
    if (text.trim() === "" || /^\S/.test(text)) {
      break;
    }
    end = line;
  }
  return end;
}

export function unitEnd(
  lines: readonly string[],
  declared: number,
  nextStart: number,
): number {
  if (continues(lines[declared - 1] ?? "")) {
    return continuationEnd(lines, declared, nextStart);
  }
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

const inValue = (path: string, line: number, declared: number): string =>
  `${path}:${line}: a declaration or annotation sits in the value that starts at line ${declared}, and the app flag rule cannot read it there. Move it out of that value onto its own line at column 1, then rerun the precheck`;

const renamedFramework = (
  path: string,
  line: number,
  name: string,
  alias: string,
): string =>
  `${path}:${line}: ${alias} renames the framework annotation ${name}, and the app flag rule cannot follow a renamed annotation. Import ${name} without an alias, then rerun the precheck`;

const typealiasFramework = (
  path: string,
  line: number,
  name: string,
  alias: string,
): string =>
  `${path}:${line}: typealias ${alias} renames the framework annotation ${name}, and the app flag rule cannot follow a renamed annotation. Write @${name} without the typealias, then rerun the precheck`;

function unreadableLines(
  lines: readonly string[],
  units: readonly LineUnit[],
): number[] {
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
    return allowed ? [] : [line];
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
    for (let line = unit.declared; line <= unit.end; line += 1) {
      const match = BODY_FRAMEWORK.exec(lines[line - 1] ?? "");
      if (match !== null) {
        const annotation = match[1] ?? match[2] ?? "";
        found.push(bodyFramework(path, line, annotation, unit.subject));
      }
    }
    return found;
  });
}

function continuationRefusals(
  path: string,
  lines: readonly string[],
  units: readonly LineUnit[],
): string[] {
  return units.flatMap((unit) => {
    const declared = unit.declared;
    if (declared === undefined || !continues(lines[declared - 1] ?? "")) {
      return [];
    }
    const found: string[] = [];
    let depth = bracketDepth(lines[declared - 1] ?? "");
    for (let line = declared + 1; line <= unit.end; line += 1) {
      const text = (lines[line - 1] ?? "").trim();
      if (
        text.startsWith("@") ||
        (depth === 0 && DECLARATION_START.test(text))
      ) {
        found.push(inValue(path, line, declared));
      }
      depth += bracketDepth(lines[line - 1] ?? "");
    }
    return found;
  });
}

function aliasRefusals(path: string, text: string): string[] {
  return withoutComments(text)
    .split("\n")
    .flatMap((raw, index) =>
      [...raw.matchAll(IMPORT_ALIAS)].flatMap((match) => {
        const name = match[1] ?? "";
        return FRAMEWORK_NAMES.includes(name)
          ? [renamedFramework(path, index + 1, name, match[2] ?? "")]
          : [];
      }),
    );
}

function typealiasRefusals(path: string, text: string): string[] {
  return withoutComments(text)
    .split("\n")
    .flatMap((line, index) => {
      const match = TYPEALIAS.exec(line);
      const name = match?.[2] ?? "";
      if (match === null || !FRAMEWORK_NAMES.includes(name)) {
        return [];
      }
      return [typealiasFramework(path, index + 1, name, match[1] ?? "")];
    });
}

export function lineRefusals(
  path: string,
  text: string,
  lines: readonly string[],
  units: readonly LineUnit[],
): string[] {
  const unclosed = unclosedCommentAt(text);
  const gaps = unreadableLines(lines, units);
  const statements = statementFindings(withoutComments(text));
  return [
    ...(unclosed === undefined ? [] : [unclosedComment(path, unclosed)]),
    ...gaps.map((line) => cannotReadLine(path, line)),
    ...bodyRefusals(path, lines, units),
    ...continuationRefusals(path, lines, units),
    ...aliasRefusals(path, text),
    ...typealiasRefusals(path, text),
    ...statements.arrays.map((line) => arrayAnnotation(path, line)),
    ...statements.unreadable
      .filter((line) => !gaps.includes(line))
      .map((line) => cannotReadLine(path, line)),
  ];
}
