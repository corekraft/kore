// The status of each ADR the capabilities list in decided-by. The kb parser reads only the numbers, so the status run resolves each one itself through the ADR lookup, in either decision folder, and reads its status from the ADR's front matter (ADR 0193, #2281).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import {
  AdrDuplicateError,
  AdrNotFoundError,
  adrPathByNumber,
} from "../adr/index.js";
import type { Capability, Finding } from "../kb/index.js";
import type { FileSystem } from "../runtime/index.js";

/** What the lookup reads: the decision folders' listings through the file system, and each ADR's text through the tree. */
export interface AdrDeps {
  fs: Pick<FileSystem, "isDirectory" | "readdir">;
  root: string;
  read: (path: string) => string | null;
}

/** The status of each listed ADR by number, and a problem for each number that names no single ADR. */
export interface AdrStatuses {
  statuses: Map<number, string>;
  problems: Finding[];
}

/** The largest ADR number: an ADR's number is four digits. */
const LARGEST_ADR = 9999;
const FIX_MISSING =
  "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it";
const FIX_DUPLICATE = "renumber one so each ADR number names one file";
const FIX_NUMBER =
  "give an ADR's number of up to four digits, such as decided-by: [193]";
const FENCE = "---";
const STATUS = "status:";

/** The status on an ADR's front matter, or undefined when its text has none. */
function statusOf(text: string | null): string | undefined {
  const lines = text?.split("\n") ?? [];
  const close = lines.indexOf(FENCE, 1);
  if (lines[0] !== FENCE || close === -1) {
    return undefined;
  }
  const line = lines.slice(1, close).find((item) => item.startsWith(STATUS));
  return line?.slice(STATUS.length).trim() || undefined;
}

/** The ADR's path, or a problem naming why the number names no single ADR; any other failure propagates. */
async function lookUp(
  capability: Capability,
  number: number,
  deps: AdrDeps,
): Promise<{ path: string } | { problem: Finding }> {
  const problem = (message: string, fix: string) => ({
    problem: {
      file: capability.file,
      line: capability.line,
      message: `capability ${capability.id} decided-by names ${message}`,
      fix,
    },
  });
  if (number > LARGEST_ADR) {
    return problem(`${number}, which is not an ADR number`, FIX_NUMBER);
  }
  try {
    return { path: await adrPathByNumber(deps.fs, deps.root, number) };
  } catch (error) {
    if (error instanceof AdrNotFoundError) {
      return problem(`ADR ${number}, which does not exist`, FIX_MISSING);
    }
    if (error instanceof AdrDuplicateError) {
      return problem(
        `ADR ${number}, which is in more than one file: ${error.paths.join(", ")}`,
        FIX_DUPLICATE,
      );
    }
    throw error;
  }
}

/** Resolves every decided-by number once, in capability order, to its ADR's status or a problem at the capability's line. */
export async function decidedByStatuses(
  capabilities: readonly Capability[],
  deps: AdrDeps,
): Promise<AdrStatuses> {
  const result: AdrStatuses = { statuses: new Map(), problems: [] };
  const seen = new Set<number>();
  for (const capability of capabilities) {
    for (const number of capability.decidedBy) {
      if (seen.has(number)) {
        continue;
      }
      seen.add(number);
      const found = await lookUp(capability, number, deps);
      if ("problem" in found) {
        result.problems.push(found.problem);
        continue;
      }
      const status = statusOf(deps.read(found.path));
      if (status !== undefined) {
        result.statuses.set(number, status);
      }
    }
  }
  return result;
}
