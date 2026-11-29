// The `capability status` command: reads each CAPABILITIES.md's evidence and writes, or checks, each status (ADR 0193, #2281). Read-only unless --write is given; --check exits 1 on any difference.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import {
  capabilityStatus,
  evidenceSource,
  repositoryTree,
  type StatusMode,
  type StatusReport,
} from "../capability/index.js";
import { format } from "../kb/index.js";
import {
  CommandError,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { statusHelp } from "./capability-help.js";
import { openLedger } from "./ledger-commands.js";

const RERUN = "run harness capability status --write to rewrite them";

/** The mode the flags name: --write, --check, or read-only by default. */
function modeOf(options: CommandContext["options"]): StatusMode {
  const write = options["write"] === true;
  const check = options["check"] === true;
  if (write && check) {
    throw new CommandError(
      "capability status takes --write or --check, not both; pick the one you mean, then rerun.",
    );
  }
  if (write) {
    return "write";
  }
  return check ? "check" : "read-only";
}

/** The summary line that says what the run did or would do. */
function summaryOf(report: StatusReport): string {
  const changed = report.capabilities.filter((row) => row.changed).length;
  const total = report.capabilities.length;
  if (report.problems.length > 0) {
    return `capability status: refused, ${report.problems.length} problem(s); nothing written`;
  }
  if (report.mode === "write") {
    return report.written.length > 0
      ? `capability status: wrote ${changed} status token(s) in ${report.written.length} file(s): ${report.written.join(", ")}`
      : `capability status: up to date, ${total} capabilities`;
  }
  if (changed === 0) {
    return `capability status: up to date, ${total} capabilities`;
  }
  return report.mode === "check"
    ? `capability status: ${changed} differ from their evidence; ${RERUN}`
    : `capability status: ${changed} would change; ${RERUN}`;
}

/** The report as one JSON object: each capability, the files written, and the problems. */
function jsonOf(report: StatusReport): string {
  return `${JSON.stringify({
    mode: report.mode,
    capabilities: report.capabilities.map((row) => ({
      id: row.id,
      domain: row.domain,
      file: row.file,
      line: row.line,
      current: row.current,
      computed: row.computed,
      changed: row.changed,
    })),
    written: report.written,
    problems: report.problems,
  })}\n`;
}

/** The report as text: a line per capability, then the summary; problems are printed as file:line lines. */
function textOf(report: StatusReport): string[] {
  const rows = report.capabilities.map((row) => {
    const status = row.changed
      ? `${row.current} -> ${row.computed}`
      : row.current;
    return `${row.domain}/${row.id}: ${status}`;
  });
  return [...rows, summaryOf(report)];
}

async function run(context: CommandContext): Promise<number> {
  const { deps, json, options } = context;
  const mode = modeOf(options);
  const root = await deps.root();
  const opened = await openLedger(context);
  if ("error" in opened) {
    throw new CommandError(opened.error);
  }
  const tree = await repositoryTree(deps.runner, deps.fs, root);
  const source = evidenceSource({
    runner: deps.runner,
    fs: deps.fs,
    clock: deps.clock,
    root,
    tree,
    ledger: opened.ledger,
  });
  const { code, report } = await capabilityStatus(mode, {
    root,
    fs: deps.fs,
    tree,
    source,
    clock: deps.clock,
  });
  const print = (text: string): void =>
    code === 0 ? deps.stdout(text) : deps.stderr(text);
  if (json) {
    print(jsonOf(report));
  } else {
    print(`${textOf(report).join("\n")}\n`);
    for (const problem of report.problems) {
      deps.stderr(`${format(problem)}\n`);
    }
  }
  return code;
}

export const capabilityCommands = {
  status: {
    help: statusHelp,
    summary:
      "write each capability's status from its evidence, or check that the files hold it",
    options: { write: "boolean", check: "boolean" },
    run,
  } satisfies Command,
};
