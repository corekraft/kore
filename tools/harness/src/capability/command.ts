// The capability status run: it reads each CAPABILITIES.md, resolves each decided-by ADR and its status, gathers the evidence, and computes each status. Read-only by default; --write rewrites only the status tokens that differ; --check fails on any difference. Any problem refuses every mode and writes nothing (ADR 0193, AGENTS.md read-only by default, #2281).
// ADR: 0193

import {
  readDomainDocuments,
  type CapabilityStatus,
  type Finding,
  type TreeDeps,
} from "../kb/index.js";
import type { Clock, FileSystem } from "../runtime/index.js";
import { decidedByStatuses } from "./adr-statuses.js";
import { gatherFacts, type EvidenceSource } from "./gather.js";
import { planStatuses } from "./plan.js";
import { rewriteStatuses } from "./rewrite.js";

export type StatusMode = "read-only" | "write" | "check";

/** The file-system methods a status run calls: it lists the decision folders to resolve each decided-by ADR, reads each CAPABILITIES.md and writes the ones that differ. */
export type StatusFileSystem = Pick<
  FileSystem,
  "exists" | "readFile" | "writeFile" | "isDirectory" | "readdir"
>;

/** What a run reads and writes: the repository root, the file system, the tree and the evidence source. */
export interface StatusDeps {
  root: string;
  fs: StatusFileSystem;
  tree: TreeDeps;
  source: EvidenceSource;
  /** The as-of time the rungs are computed at: now. */
  clock: Clock;
}

/** One capability: where it is, the status its file holds, the status its evidence gives, and whether they differ. */
export interface StatusRow {
  id: string;
  domain: string;
  file: string;
  line: number;
  current: CapabilityStatus;
  computed: CapabilityStatus;
  changed: boolean;
  /** Whether the capability guards a flag, so an activation can reach live; a flag: none capability never can. */
  flagNamed: boolean;
}

export interface StatusReport {
  mode: StatusMode;
  capabilities: StatusRow[];
  /** The files a --write run rewrote, in the order of their first capability. */
  written: string[];
  problems: Finding[];
}

export interface StatusResult {
  code: number;
  report: StatusReport;
}

const CAPABILITY_FILE = /\/CAPABILITIES\.md$/;
const FIX_REWRITE =
  "write its status as a quoted or bare token on its own line of the capabilities list";

/** A status row per capability the plan gives a status, in file order. */
function rowsOf(
  statuses: Awaited<ReturnType<typeof planStatuses>>["statuses"],
): StatusRow[] {
  return statuses.map(({ capability, computed }) => ({
    id: capability.id,
    domain: capability.domain,
    file: capability.file,
    line: capability.line,
    current: capability.status,
    computed,
    changed: capability.status !== computed,
    flagNamed: capability.flag.kind === "flag",
  }));
}

/**
 * Rewrites each differing status in its file, one row at a time, and writes only when every row
 * changed. A row whose token cannot be found is a problem, and then no file is written.
 */
async function writeStatuses(
  rows: readonly StatusRow[],
  deps: StatusDeps,
): Promise<StatusResult> {
  const mode: StatusMode = "write";
  const texts = new Map<string, string>();
  const problems: Finding[] = [];
  for (const row of rows.filter((item) => item.changed)) {
    const before =
      texts.get(row.file) ??
      (await deps.fs.readFile(`${deps.root}/${row.file}`));
    const after = rewriteStatuses(before, new Map([[row.id, row.computed]]));
    if (after === before) {
      problems.push({
        file: row.file,
        line: row.line,
        message: `capability ${row.id} status could not be rewritten`,
        fix: FIX_REWRITE,
      });
    }
    texts.set(row.file, after);
  }
  if (problems.length > 0) {
    return {
      code: 1,
      report: { mode, capabilities: [...rows], written: [], problems },
    };
  }
  const written: string[] = [];
  for (const [file, text] of texts) {
    await deps.fs.writeFile(`${deps.root}/${file}`, text);
    written.push(file);
  }
  return {
    code: 0,
    report: { mode, capabilities: [...rows], written, problems: [] },
  };
}

/** Runs the status in one mode: refusals first, then the mode's own step. */
export async function capabilityStatus(
  mode: StatusMode,
  deps: StatusDeps,
): Promise<StatusResult> {
  const documents = readDomainDocuments(deps.tree);
  // The kb parser reads decided-by as numbers only, so the run resolves each ADR and its status itself.
  const adrs = await decidedByStatuses(documents.capabilities, {
    fs: deps.fs,
    root: deps.root,
    read: (path) => deps.tree.read(path),
  });
  const facts = await gatherFacts(documents.capabilities, deps.source);
  const plan = planStatuses(
    documents.capabilities,
    adrs.statuses,
    facts,
    deps.clock.now(),
  );
  const problems = [
    ...documents.problems.filter((problem) =>
      CAPABILITY_FILE.test(problem.file),
    ),
    ...adrs.problems,
    ...plan.problems,
  ];
  const rows = rowsOf(plan.statuses);
  if (problems.length > 0) {
    return {
      code: 1,
      report: { mode, capabilities: rows, written: [], problems },
    };
  }
  if (mode === "write") {
    return await writeStatuses(rows, deps);
  }
  const differs = rows.some((row) => row.changed);
  return {
    code: mode === "check" && differs ? 1 : 0,
    report: { mode, capabilities: rows, written: [], problems: [] },
  };
}
