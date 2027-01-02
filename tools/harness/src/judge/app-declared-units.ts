import type { ChangedFile } from "./diff.js";
import {
  appOf,
  codeOf,
  gatesOnLine,
  isAppSource,
  mentions,
  nearGatesOnLine,
  type NearGate,
} from "./app-declared-source.js";
import {
  PACKAGE,
  lineRefusals,
  startsAbove,
  unitEnd,
  type LineUnit,
} from "./app-declared-lines.js";

export interface Unit {
  name: string | undefined;
  file: string;
  key: string;
  start: number;
  end: number;
  framework: boolean;
  declared?: number;
}

export interface Near extends NearGate {
  file: string;
  line: number;
  key: string;
}

export interface Reached {
  file: string;
  line: number;
}

export interface Placement {
  reached?: Reached;
}

export interface AppScan {
  app: string;
  units: Unit[];
  lines: ReadonlyMap<string, readonly string[]>;
  gates: { flag: string; file: string; line: number; key: string }[];
  near: Near[];
  unreadable: string[];
  refusals: string[];
}

const DECLARATION =
  /^(?:(?:public|private|internal|protected|export|open|abstract|sealed|data|enum|annotation|final|static|suspend|inline)\s+)*(?:class|object|interface|fun|function|record)\s+([A-Za-z_$][\w$]*)/;
const VALUE =
  /^(?:(?:public|private|internal|protected|export|const|lateinit)\s+)*(?:val|var|const|let|typealias)\s+([A-Za-z_$][\w$]*)/;
const ARROW =
  /^(?=\S)(?:export\s+)?(?:default\s+)?(?:(?:const|let|var|val)\s+)?([A-Za-z_$][\w$]*)?.*=>/;
const FRAMEWORK =
  /@(?:\w+\.)*(?:Component|Service|Repository|Controller|RestController|Configuration|ControllerAdvice|RestControllerAdvice|Scheduled|EventListener|SpringBootApplication|SpringBootConfiguration)\b/;

export const subjectOf = (unit: Unit): string =>
  unit.name ?? `the code at line ${unit.start}`;

function declarationsOf(
  lines: readonly string[],
): { name: string | undefined; at: number }[] {
  return lines.flatMap((line, index) => {
    const match =
      DECLARATION.exec(line) ?? VALUE.exec(line) ?? ARROW.exec(line);
    return match === null ? [] : [{ name: match[1], at: index + 1 }];
  });
}

const frameworkIn = (
  lines: readonly string[],
  start: number,
  end: number,
): boolean => lines.slice(start - 1, end).some((line) => FRAMEWORK.test(line));

const asLineUnit = (unit: Unit): LineUnit => ({
  declared: unit.declared,
  start: unit.start,
  end: unit.end,
  subject: subjectOf(unit),
});

function unitsOf(path: string, lines: readonly string[]): Unit[] {
  const declared = declarationsOf(lines);
  if (declared.length === 0) {
    return [
      {
        name: undefined,
        file: path,
        key: `${path}:1`,
        start: 1,
        end: lines.length,
        framework: frameworkIn(lines, 1, lines.length),
      },
    ];
  }
  const starts = declared.map((d) => {
    let at = d.at;
    while (at > 1 && startsAbove(lines[at - 2] ?? "")) {
      at -= 1;
    }
    return at;
  });
  const units = declared.map((d, i) => {
    const start = starts[i] ?? 1;
    const end = unitEnd(lines, d.at, starts[i + 1] ?? lines.length + 1);
    return {
      name: d.name,
      file: path,
      key: `${path}:${start}`,
      start,
      end,
      framework: frameworkIn(lines, start, end),
      declared: d.at,
    };
  });
  const first = starts[0] ?? 1;
  const header = lines
    .slice(0, first - 1)
    .some((line) => line.trim() !== "" && !PACKAGE.test(line));
  return header
    ? [
        {
          name: undefined,
          file: path,
          key: `${path}:1`,
          start: 1,
          end: first - 1,
          framework: frameworkIn(lines, 1, first - 1),
        },
        ...units,
      ]
    : units;
}

export function scanApp(
  app: string,
  files: readonly ChangedFile[],
  texts: ReadonlyMap<string, string>,
): AppScan {
  const units: Unit[] = [];
  const lines = new Map<string, readonly string[]>();
  const gates: AppScan["gates"] = [];
  const near: Near[] = [];
  const unreadable: string[] = [];
  const refusals: string[] = [];
  for (const file of files.filter((f) => isAppSource(f) && appOf(f) === app)) {
    const text = texts.get(file.path);
    if (text === undefined) {
      unreadable.push(file.path);
      continue;
    }
    const codeLines = codeOf(text).split("\n");
    const fileUnits = unitsOf(file.path, codeLines);
    lines.set(file.path, codeLines);
    units.push(...fileUnits);
    refusals.push(
      ...lineRefusals(file.path, text, codeLines, fileUnits.map(asLineUnit)),
    );
    codeLines.forEach((content, index) => {
      const line = index + 1;
      const unit = fileUnits.find((u) => u.start <= line && line <= u.end);
      if (unit === undefined) {
        return;
      }
      const inHeader = unit.declared !== undefined && line < unit.declared;
      const flags = inHeader ? gatesOnLine(content, app) : [];
      for (const flag of flags) {
        gates.push({ flag, file: file.path, line, key: unit.key });
      }
      if (!inHeader) {
        for (const found of nearGatesOnLine(content, app)) {
          near.push({ ...found, file: file.path, line, key: unit.key });
        }
      }
    });
  }
  return { app, units, lines, gates, near, unreadable, refusals };
}

const JVM_SOURCE = /\.(kt|java)$/;

const familyOf = (path: string): string =>
  JVM_SOURCE.test(path) ? "jvm" : "script";

function referenceTo(
  name: string,
  target: Unit,
  scan: AppScan,
  placed: ReadonlyMap<string, Placement>,
): Reached | undefined {
  for (const unit of scan.units) {
    if (
      !placed.has(unit.key) ||
      unit.key === target.key ||
      familyOf(unit.file) !== familyOf(target.file)
    ) {
      continue;
    }
    const codeLines = scan.lines.get(unit.file) ?? [];
    for (let line = unit.start; line <= unit.end; line += 1) {
      if (mentions(codeLines[line - 1] ?? "", name)) {
        return { file: unit.file, line };
      }
    }
  }
  return undefined;
}

export function placeUnits(
  flag: string,
  scan: AppScan,
): Map<string, Placement> {
  const placed = new Map<string, Placement>();
  for (const gate of scan.gates) {
    if (gate.flag === flag) {
      placed.set(gate.key, {});
    }
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const unit of scan.units) {
      if (placed.has(unit.key) || unit.name === undefined || unit.framework) {
        continue;
      }
      const from = referenceTo(unit.name, unit, scan, placed);
      if (from !== undefined) {
        placed.set(unit.key, { reached: from });
        grew = true;
      }
    }
  }
  return placed;
}
