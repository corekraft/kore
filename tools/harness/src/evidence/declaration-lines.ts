export const SAFETY = /^\s*Safety pattern:/i;
export const EVIDENCE = /^## Evidence\s*$/;
export const WIDE_DECLARATION =
  /^\s*((Refs|Closes)\s+#\d+|Idea:|Expand step:|Reason:|Pattern override:|No flag:|Live run:|Decision:|Safety pattern:)/i;

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

function closesFence(line: string, open: string): boolean {
  const close = /^ {0,3}(`{3,}|~{3,})[ \t\r]*$/.exec(line);
  const run = close?.[1] ?? "";
  return run[0] === open[0] && run.length >= open.length;
}

export function isDeclarationLine(line: string): boolean {
  return WIDE_DECLARATION.test(line) || EVIDENCE.test(line);
}

export function endOfSection(
  lines: readonly string[],
  from: number,
  limit: number,
): number {
  let fence: string | undefined;
  for (let i = from; i < limit; i++) {
    const line = lines[i] ?? "";
    if (fence !== undefined) {
      if (closesFence(line, fence)) {
        fence = undefined;
      }
    } else {
      const open = FENCE_OPEN.exec(line);
      if (open !== null) {
        fence = open[1] ?? "";
      } else if (line.startsWith("## ")) {
        return i;
      }
    }
  }
  return limit;
}

export function declarationLineIn(
  lines: readonly string[],
  from: number,
  to: number,
): number {
  let fence: string | undefined;
  for (let i = from; i < to; i++) {
    const line = lines[i] ?? "";
    if (fence !== undefined) {
      if (closesFence(line, fence)) {
        fence = undefined;
      }
    } else {
      const open = FENCE_OPEN.exec(line);
      if (open !== null) {
        fence = open[1] ?? "";
      } else if (WIDE_DECLARATION.test(line)) {
        return i;
      }
    }
  }
  return -1;
}

export interface DeclarationBounds {
  start: number;
  safety: number;
}

export function declarationBoundsOf(
  lines: readonly string[],
  declaration: RegExp,
): DeclarationBounds | undefined {
  let safety = -1;
  for (let i = 0; i < lines.length; i++) {
    if (SAFETY.test(lines[i] ?? "")) {
      safety = i;
    }
  }
  if (safety < 0) {
    return undefined;
  }
  let start = safety;
  while (start > 0 && declaration.test(lines[start - 1] ?? "")) {
    start--;
  }
  return { start, safety };
}
