const NONE = /^[ \t]*(?:[●⏺][ \t]+)?VERDICT: none[ \t\r]*$/gm;
const FINDINGS = /^[ \t]*(?:[●⏺][ \t]+)?VERDICT: findings[ \t\r]*$/gm;
const END = /^[ \t]*(?:[●⏺][ \t]+)?END VERDICT[ \t\r]*$/m;

function lastMarker(
  text: string,
  marker: RegExp,
): { start: number; end: number } | undefined {
  const last = [...text.matchAll(marker)].at(-1);
  return last === undefined
    ? undefined
    : { start: last.index, end: last.index + last[0].length };
}

export function readVerdict(text: string): string[] | undefined {
  const none = lastMarker(text, NONE);
  const found = lastMarker(text, FINDINGS);
  if (none !== undefined && (found === undefined || none.start > found.start)) {
    return [];
  }
  if (found === undefined) {
    return undefined;
  }
  const rest = text.slice(found.end);
  const end = END.exec(rest);
  if (end === null) {
    return undefined;
  }
  const findings = joinWrapped(
    rest
      .slice(0, end.index)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== ""),
  );
  return findings.length === 0 ? undefined : findings;
}

const FIELDS = 4;

function joinWrapped(rows: string[]): string[] {
  const findings: string[] = [];
  for (const row of rows) {
    const last = findings.at(-1);
    if (last !== undefined && last.split("|").length < FIELDS) {
      findings[findings.length - 1] = last + row;
    } else {
      findings.push(row);
    }
  }
  return findings;
}
