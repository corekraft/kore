// The bare `ADR: NNNN` code marker: its number resolves through the ADR lookup at its classified home (ADR 0193 Refinements).
// ADR: 0193
// Docs: infra/plans/4-knowledge.md#step-3-knowledge-health-check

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

/** Looks an ADR number up: the path of the one ADR that carries it, or a rejection with an ADR error. */
export type AdrPathOf = (number: string) => Promise<string>;

/** An ADR's number is its four digits; a longer one names no ADR. */
const FOUR_DIGITS = 4;

/** The finding for a number that names no ADR or more than one; any other lookup failure is a bug and propagates. */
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

/** The finding one bare marker has, or null when its number resolves to one ADR and its anchor, if any, is in that ADR. */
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

/**
 * The bare `ADR: NNNN` markers in code: each number resolves through `adrPath`
 * to one ADR at its classified home, and a `#anchor` is checked in the ADR
 * it resolves to. Async because the lookup reads the filesystem; findings()
 * leaves these markers to this check.
 */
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
