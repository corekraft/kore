import { ProductsError } from "./error.js";

export interface MarkedLine {
  line: number;
  text: string;
}

function markerLine(
  lines: readonly string[],
  marker: string,
): number | undefined {
  const found = lines.flatMap((line, index) =>
    line.trim() === marker ? [index] : [],
  );
  if (found.length > 1) {
    throw new ProductsError(
      `${marker} appears ${found.length} times; each marker appears once in the context map.`,
    );
  }
  return found[0];
}

export function markedBlock(
  text: string,
  name: string,
  what: string,
): MarkedLine[] {
  const lines = text.split("\n").map((line) => line.replace(/\r$/, ""));
  const begin = markerLine(lines, `<!-- ${name}:begin -->`);
  const end = markerLine(lines, `<!-- ${name}:end -->`);
  const placement = `the ${what} must sit between the ${name}:begin and ${name}:end markers.`;
  if (begin === undefined) {
    throw new ProductsError(
      `docs/domains/context-map.md has no <!-- ${name}:begin --> line; ${placement}`,
    );
  }
  if (end === undefined) {
    throw new ProductsError(
      `docs/domains/context-map.md has no <!-- ${name}:end --> line; ${placement}`,
    );
  }
  if (end < begin) {
    throw new ProductsError(
      `<!-- ${name}:end --> comes before <!-- ${name}:begin -->; the ${what} sits between them.`,
    );
  }
  return lines
    .slice(begin + 1, end)
    .map((line, index) => ({ line: begin + 2 + index, text: line }))
    .filter((entry) => entry.text.trim() !== "");
}

export function cellsOf(line: string): string[] | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return undefined;
  }
  return trimmed
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}
