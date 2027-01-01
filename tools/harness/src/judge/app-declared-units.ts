import type { ChangedFile } from "./diff.js";
import {
  appOf,
  codeOf,
  escapeRegex,
  gatesOnLine,
  isAppSource,
} from "./app-declared-source.js";

export interface Unit {
  name: string | undefined;
  file: string;
  key: string;
  start: number;
  end: number;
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
}

const DECLARATION =
  /^(?:(?:public|private|internal|protected|export|open|abstract|sealed|data|enum|annotation|final|static|suspend|inline)\s+)*(?:class|object|interface|fun|function|record)\s+([A-Za-z_$][\w$]*)/;
const ANNOTATION = /^\s*@/;

export const subjectOf = (unit: Unit): string => unit.name ?? "the file";

function unitsOf(path: string, lines: readonly string[]): Unit[] {
  const declared = lines.flatMap((line, index) => {
    const name = DECLARATION.exec(line)?.[1];
    return name === undefined ? [] : [{ name, at: index + 1 }];
  });
  if (declared.length === 0) {
    return [
      {
        name: undefined,
        file: path,
        key: `${path}:1`,
        start: 1,
        end: lines.length,
      },
    ];
  }
  const starts = declared.map((d) => {
    let at = d.at;
    while (at > 1 && ANNOTATION.test(lines[at - 2] ?? "")) {
      at -= 1;
    }
    return at;
  });
  return declared.map((d, i) => {
    const start = starts[i] ?? 1;
    return {
      name: d.name,
      file: path,
      key: `${path}:${start}`,
      start,
      end: (starts[i + 1] ?? lines.length + 1) - 1,
    };
  });
}

export function scanApp(
  app: string,
  files: readonly ChangedFile[],
  texts: ReadonlyMap<string, string>,
): AppScan {
  const units: Unit[] = [];
  const lines = new Map<string, readonly string[]>();
  const gates: AppScan["gates"] = [];
  for (const file of files.filter((f) => isAppSource(f) && appOf(f) === app)) {
    const text = texts.get(file.path);
    if (text === undefined) {
      continue;
    }
    const codeLines = codeOf(text).split("\n");
    const fileUnits = unitsOf(file.path, codeLines);
    lines.set(file.path, codeLines);
    units.push(...fileUnits);
    codeLines.forEach((content, index) => {
      const line = index + 1;
      const unit = fileUnits.find((u) => u.start <= line && line <= u.end);
      for (const flag of gatesOnLine(content, app)) {
        if (unit !== undefined) {
          gates.push({ flag, file: file.path, line, key: unit.key });
        }
      }
    });
  }
  return { app, units, lines, gates };
}

function referenceTo(
  name: string,
  key: string,
  scan: AppScan,
  placed: ReadonlyMap<string, Placement>,
): Reached | undefined {
  const pattern = new RegExp(`(?<![\\w$])${escapeRegex(name)}(?![\\w$])`);
  for (const unit of scan.units) {
    if (!placed.has(unit.key) || unit.key === key) {
      continue;
    }
    const codeLines = scan.lines.get(unit.file) ?? [];
    for (let line = unit.start; line <= unit.end; line += 1) {
      if (pattern.test(codeLines[line - 1] ?? "")) {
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
      if (placed.has(unit.key) || unit.name === undefined) {
        continue;
      }
      const from = referenceTo(unit.name, unit.key, scan, placed);
      if (from !== undefined) {
        placed.set(unit.key, { reached: from });
        grew = true;
      }
    }
  }
  return placed;
}
