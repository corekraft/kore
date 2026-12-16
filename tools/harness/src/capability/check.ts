import type { Finding, TreeDeps } from "../kb/index.js";
import { CommandError, type CliDeps } from "../runtime/index.js";
import { capabilityStatus, type StatusReport } from "./command.js";
import { evidenceSource } from "./source.js";

export interface CapabilityProblems {
  findings: Finding[];
  lines: string[];
  warnings: Finding[];
}

const FIX =
  "run node skills/bin/harness.mjs capability status --write to rewrite it";

function classify(report: StatusReport): CapabilityProblems {
  const findings: Finding[] = [...report.problems];
  for (const row of report.capabilities.filter((item) => item.changed)) {
    findings.push({
      file: row.file,
      line: row.line,
      message: `capability ${row.id} is marked ${row.current} but its evidence gives ${row.computed}`,
      fix: FIX,
    });
  }
  return { findings, lines: [], warnings: [] };
}

export async function capabilityCheck(
  deps: CliDeps,
  root: string,
  tree: TreeDeps,
): Promise<CapabilityProblems> {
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
      }),
    });
    return classify(report);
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
