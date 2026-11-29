// The marked-table layout of docs/domains/context-map.md: a block sits between two
// whole-line HTML comment markers, `<!-- <name>:begin -->` and `<!-- <name>:end -->`,
// and holds one pipe table. Both the product table and the exempt list read their
// block this way, so a marker or a row is read the same in each (ADR 0193, #2284).

import { ProductsError } from "./error.js";

/** One line of a marked block, with its 1-based line number in the file. */
export interface MarkedLine {
  line: number;
  text: string;
}

/** The one line of the text that is exactly `marker`, as a 0-based index; undefined when it is absent. */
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

/**
 * The non-blank lines between `<!-- name:begin -->` and `<!-- name:end -->`, each with its
 * line number. `what` names the block in the refusals, such as "product table".
 */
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

/** A table row's cells between its outer pipes, or undefined when the line is not a table row. */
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
