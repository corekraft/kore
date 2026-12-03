import { resolve } from "node:path";
import type { Finding, TreeDeps } from "../kb/index.js";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { CommandError, mainRoot, type CliDeps } from "../runtime/index.js";
import { capabilityStatus, type StatusReport } from "./command.js";
import { evidenceSource } from "./source.js";

export interface CapabilityProblems {
  findings: Finding[];
  lines: string[];
  warnings: Finding[];
}

const FIX =
  "run node skills/bin/harness.mjs capability status --write to rewrite it";

const NO_ACTIVATIONS = {
  list: () => Promise.resolve({ events: [], skipped: 0 }),
};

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
