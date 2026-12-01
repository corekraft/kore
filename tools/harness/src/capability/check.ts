// The capability check kb-check runs: the status run in read-only mode, its rows compared with each CAPABILITIES.md. Where the ledger file is missing (CI), no activations are read, so a live capability that names a flag is a warning and every other difference is a finding (#2282, D2). A gh failure is one line, never a clean check (D1).
// ADR: 0193

import { resolve } from "node:path";
import type { Finding, TreeDeps } from "../kb/index.js";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { CommandError, mainRoot, type CliDeps } from "../runtime/index.js";
import { capabilityStatus, type StatusReport } from "./command.js";
import { evidenceSource } from "./source.js";

/** What kb-check reports from the capability check: findings, full lines that each count as a finding, and warnings that never fail --strict. */
export interface CapabilityProblems {
  findings: Finding[];
  lines: string[];
  warnings: Finding[];
}

const FIX =
  "run node skills/bin/harness.mjs capability status --write to rewrite it";

/** Reads no activations: the ledger file is missing, so no flag can show as activated. */
const NO_ACTIVATIONS = {
  list: () => Promise.resolve({ events: [], skipped: 0 }),
};

/** The main checkout's ledger, read only when its file exists; undefined when the file or the main checkout is missing. */
async function ledgerOf(
  deps: CliDeps,
): Promise<Pick<Ledger, "list"> | undefined> {
  const main = await mainRoot(deps);
  if (main === undefined) {
    return undefined;
  }
  const path = resolve(main, DEFAULT_LEDGER);
  if (!(await deps.fs.exists(path))) {
    return undefined;
  }
  return new Ledger(deps.fs, deps.clock, deps.ids, path);
}

/** The rows that differ become findings, except a live capability that names a flag while no ledger is read, which warns. The run's own refusals are findings too. */
function classify(
  report: StatusReport,
  ledgerPresent: boolean,
): CapabilityProblems {
  const findings: Finding[] = [...report.problems];
  const warnings: Finding[] = [];
  for (const row of report.capabilities.filter((item) => item.changed)) {
    const problem: Finding = {
      file: row.file,
      line: row.line,
      message: `capability ${row.id} is marked ${row.current} but its evidence gives ${row.computed}`,
      fix: FIX,
    };
    if (!ledgerPresent && row.current === "live" && row.flagNamed) {
      warnings.push(problem);
    } else {
      findings.push(problem);
    }
  }
  return { findings, lines: [], warnings };
}

/** Runs the capability status in read-only mode and classifies its rows for kb-check. A CommandError (a gh call that failed, or a missing manifest) is one line naming what could not be read; any other error is rethrown. */
export async function capabilityCheck(
  deps: CliDeps,
  root: string,
  tree: TreeDeps,
): Promise<CapabilityProblems> {
  const ledger = await ledgerOf(deps);
  try {
    const { report } = await capabilityStatus("read-only", {
      root,
      fs: deps.fs,
      tree,
      clock: deps.clock,
      source: evidenceSource({
        runner: deps.runner,
        fs: deps.fs,
        clock: deps.clock,
        root,
        tree,
        ledger: ledger ?? NO_ACTIVATIONS,
      }),
    });
    return classify(report, ledger !== undefined);
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    return {
      findings: [],
      lines: [
        `capability status could not read its evidence: ${error.message}`,
      ],
      warnings: [],
    };
  }
}
