import {
  LanesError,
  applyWrites,
  describeWrite,
  planSync,
  readLanesInput,
  resolveBdDatabase,
  type BdWrite,
} from "../lanes/index.js";
import { FlagError } from "../flag/index.js";
import { markerAuthorsOn } from "../marker-author/index.js";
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
import { markerTrustOf } from "./poll-helpers.js";

const FAILED = 1;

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

function printDatabase({ deps, json }: CommandContext, database: string): void {
  if (json) {
    deps.stderr(`${JSON.stringify({ database })}\n`);
    return;
  }
  deps.stdout(`bd database: ${database}\n`);
}

function printApplied({ deps, json }: CommandContext, writes: BdWrite[]): void {
  if (json) {
    deps.stdout(`${JSON.stringify(writes)}\n`);
  } else if (writes.length === 0) {
    deps.stdout("no writes\n");
  }
}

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

async function markerAuthorsFlag(
  context: CommandContext,
  root: string,
): Promise<boolean> {
  try {
    return (await markerAuthorsOn(context.deps.fs, root)) === true;
  } catch (error) {
    if (!(error instanceof FlagError)) {
      throw error;
    }
    throw new LanesError(
      `The local flag overlay could not be read, so the marker-known-authors flag cannot be checked, with the flag on or off. ${error.message}`,
    );
  }
}

async function runSync(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const root = await deps.root();
  const trust = await markerTrustOf(
    context,
    await markerAuthorsFlag(context, root),
  );
  if ("error" in trust) {
    throw new LanesError(trust.error);
  }
  const database = await resolveBdDatabase(deps.runner, root);
  printDatabase(context, database);
  const writes = planSync(
    await readLanesInput(deps.runner, root, database, trust.value),
  );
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
  const open = await openGraphOf(context);
  await printLead(context, open);
  await printGraph(context, open);
  return 0;
}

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

export const lanesCommands = {
  sync: {
    summary:
      "mirror GitHub's open issues and PRs into bd; --dry-run prints the writes without making them",
    options: { "dry-run": "boolean" },
    help: syncHelp,
    run: guardedSync,
  },
} satisfies Record<string, Command>;
