// kb-check's decided-by check: each ADR number a capability lists in decided-by must resolve through the ADR lookup to one ADR at its classified home. The parser reads the numbers only, so a reader whose tree holds no ADRs, such as measure's ladder, keeps the capability (ADR 0193).
// ADR: 0193

import {
  AdrDuplicateError,
  AdrHomeError,
  AdrNotFoundError,
} from "../adr/index.js";
import type { AdrPathOf } from "./adr-markers.js";
import type { Capability } from "./domain-capabilities.js";
import { readDomainDocuments } from "./domain-documents.js";
import type { TreeDeps } from "./findings.js";
import { finding, type Finding } from "./markdown.js";

/** The largest ADR number: an ADR's number is four digits. */
const LARGEST_ADR = 9999;
const FIX_MISSING =
  "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it";
const FIX_DUPLICATE = "renumber one so each ADR number names one file";
const FIX_NUMBER =
  "give an ADR's number of up to four digits, such as decided-by: [193]";

/** The finding one decided-by number has, or null when it resolves to one ADR; a lookup failure that is not an ADR error propagates. */
async function numberProblem(
  capability: Capability,
  number: number,
  adrPath: AdrPathOf,
): Promise<Finding | null> {
  const { file, line, id } = capability;
  if (number > LARGEST_ADR) {
    return finding(
      file,
      line,
      `capability ${id} decided-by names ${number}, which is not an ADR number`,
      FIX_NUMBER,
    );
  }
  try {
    await adrPath(String(number).padStart(4, "0"));
    return null;
  } catch (error) {
    if (error instanceof AdrNotFoundError) {
      return finding(
        file,
        line,
        `capability ${id} decided-by names ADR ${number}, which does not exist`,
        FIX_MISSING,
      );
    }
    if (error instanceof AdrDuplicateError) {
      return finding(
        file,
        line,
        `capability ${id} decided-by names ADR ${number}, which is in more than one file: ${error.paths.join(", ")}`,
        FIX_DUPLICATE,
      );
    }
    if (error instanceof AdrHomeError) {
      return finding(file, line, error.problem, error.fix);
    }
    throw error;
  }
}

/**
 * A finding for each decided-by number that names no ADR, or more than one, at its capability's
 * line. Async because the lookup reads the file system, like the bare ADR marker check.
 */
export async function decidedByFindings(
  deps: TreeDeps,
  adrPath: AdrPathOf,
): Promise<Finding[]> {
  const problems: Finding[] = [];
  for (const capability of readDomainDocuments(deps).capabilities) {
    for (const number of capability.decidedBy) {
      const problem = await numberProblem(capability, number, adrPath);
      if (problem !== null) {
        problems.push(problem);
      }
    }
  }
  return problems;
}
