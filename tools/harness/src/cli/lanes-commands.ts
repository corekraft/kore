import {
  LanesError,
  applyWrites,
  describeWrite,
  planSync,
  readLanesInput,
  resolveBdDatabase,
  type BdWrite,
} from "../lanes/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import {
  leadReportOf,
  renderLead,
  type LeadReport,
} from "./lanes-next-lead.js";
import {
  graphReportOf,
  openGraphOf,
  renderGraph,
  type OpenGraph,
} from "./lanes-graph.js";
import { syncHelp } from "./lanes-help.js";

const FAILED = 1;

/** The writes a dry run prints: one line each, or one JSON array under --json. */
function printWrites({ deps, json }: CommandContext, writes: BdWrite[]): void {
  if (json) {
    deps.stdout(`${JSON.stringify(writes)}\n`);
    return;
  }
  if (writes.length === 0) {
    deps.stdout("no writes\n");
    return;
  }
  for (const write of writes) {
    deps.stdout(`${describeWrite(write)}\n`);
  }
}

/** Names the bd database the run reads and writes; under --json as one JSON object on stderr, so stdout stays one JSON array. */
function printDatabase({ deps, json }: CommandContext, database: string): void {
  if (json) {
    deps.stderr(`${JSON.stringify({ database })}\n`);
    return;
  }
  deps.stdout(`bd database: ${database}\n`);
}

/** The writes an applied run made, once they all land: one JSON array under --json, else "no writes" when there were none. */
function printApplied({ deps, json }: CommandContext, writes: BdWrite[]): void {
  if (json) {
    deps.stdout(`${JSON.stringify(writes)}\n`);
  } else if (writes.length === 0) {
    deps.stdout("no writes\n");
  }
}

/**
 * The whole-graph report every pass ends with (#2202): its text on stdout, or under --json one JSON
 * object on stderr, so stdout stays the one JSON array of writes. It never changes the exit code.
 */
async function printGraph(
  context: CommandContext,
  open: OpenGraph,
): Promise<void> {
  const { deps, json } = context;
  const report = await graphReportOf(context, open);
  if (json) {
    deps.stderr(`${JSON.stringify({ graph: report })}\n`);
    return;
  }
  deps.stdout(renderGraph(report));
}

/**
 * The next-lead proposal (#2234): its text on stdout, or under --json one JSON object on stderr, so stdout
 * stays the one JSON array of writes. It proposes and starts nothing, and it never changes the exit code.
 */
async function printLead(
  context: CommandContext,
  open: OpenGraph,
): Promise<void> {
  const { deps, json } = context;
  const report: LeadReport = await leadReportOf(context, open);
  if (json) {
    deps.stderr(`${JSON.stringify({ lead: report })}\n`);
    return;
  }
  deps.stdout(renderLead(report));
}

async function runSync(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const root = await deps.root();
  // Resolved once and passed on every bd call, so no read or write lands in a database bd found on its own.
  const database = await resolveBdDatabase(deps.runner, root);
  printDatabase(context, database);
  const writes = planSync(await readLanesInput(deps.runner, root, database));
  if (context.options["dry-run"] === true) {
    printWrites(context, writes);
  } else {
    await applyWrites(deps.runner, root, database, writes, (write) => {
      if (!json) {
        deps.stdout(`${describeWrite(write)}\n`);
      }
    });
    printApplied(context, writes);
  }
  // One read of the open graph serves both the next-lead line and the graph report: each issue is a GitHub call.
  const open = await openGraphOf(context);
  await printLead(context, open);
  await printGraph(context, open);
  return 0;
}

/** Reports a sync failure this command names, with its fix, and exits 1; anything else is a bug and propagates. */
async function guardedSync(context: CommandContext): Promise<number> {
  try {
    return await runSync(context);
  } catch (error) {
    if (!(error instanceof LanesError)) {
      throw error;
    }
    const { json, deps } = context;
    deps.stderr(
      json
        ? `${JSON.stringify({ error: error.message })}\n`
        : `${error.message}\n`,
    );
    return FAILED;
  }
}

/** The lanes domain's commands: its one command, `lanes sync`. */
export const lanesCommands = {
  sync: {
    summary:
      "mirror GitHub's open issues and PRs into bd; --dry-run prints the writes without making them",
    options: { "dry-run": "boolean" },
    help: syncHelp,
    run: guardedSync,
  },
} satisfies Record<string, Command>;
