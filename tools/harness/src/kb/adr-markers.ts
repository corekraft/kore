import {
  AdrDuplicateError,
  AdrHomeError,
  AdrNotFoundError,
} from "../adr/index.js";
import {
  MARKER,
  bareAdr,
  openTree,
  type BareAdr,
  type Tree,
  type TreeDeps,
} from "./findings.js";
import { finding, type Finding } from "./markdown.js";

export type AdrPathOf = (number: string) => Promise<string>;

const FOUR_DIGITS = 4;

function lookupProblem(
  file: string,
  line: number,
  number: string,
  error: unknown,
): Finding {
  if (error instanceof AdrNotFoundError) {
    return finding(
      file,
      line,
      `ADR: ${number} names no ADR in docs/decisions or docs/domains/*/decisions`,
      "use the number of an ADR listed in docs/index.md, or remove the marker",
    );
  }
  if (error instanceof AdrDuplicateError) {
    return finding(
      file,
      line,
      `ADR: ${number} is in more than one file: ${error.paths.join(", ")}`,
      "renumber one so each ADR number names one file",
    );
  }
  if (error instanceof AdrHomeError) {
    return finding(file, line, error.problem, error.fix);
  }
  throw error;
}

async function markerProblem(
  tree: Tree,
  file: string,
  line: number,
  bare: BareAdr,
  adrPath: AdrPathOf,
): Promise<Finding | null> {
  const { number, anchor } = bare;
  if (number.length > FOUR_DIGITS) {
    return finding(
      file,
      line,
      `ADR: ${number} is not an ADR number`,
      "give its four digits, such as 0155",
    );
  }
  let path: string;
  try {
    path = await adrPath(number);
  } catch (error) {
    return lookupProblem(file, line, number, error);
  }
  return anchor
    ? tree.anchorProblem(file, line, "ADR: anchor", path, anchor)
    : null;
}

export async function adrMarkerFindings(
  deps: TreeDeps,
  adrPath: AdrPathOf,
): Promise<Finding[]> {
  const tree = openTree(deps);
  const problems: Finding[] = [];
  for (const file of tree.files.filter((name) => !name.endsWith(".md"))) {
    const text = tree.deps.read(file);
    if (text === null) {
      continue;
    }
    for (const [position, line] of text.split("\n").entries()) {
      const match = MARKER.exec(line);
      const bare = match ? bareAdr(match) : null;
      if (!bare) {
        continue;
      }
      const problem = await markerProblem(
        tree,
        file,
        position + 1,
        bare,
        adrPath,
      );
      if (problem) {
        problems.push(problem);
      }
    }
  }
  return problems;
}
