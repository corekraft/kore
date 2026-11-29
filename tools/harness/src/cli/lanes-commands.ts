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

async function runSync(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const root = await deps.root();
  // Resolved once and passed on every bd call, so no read or write lands in a database bd found on its own.
  const database = await resolveBdDatabase(deps.runner, root);
  printDatabase(context, database);
  const writes = planSync(await readLanesInput(deps.runner, root, database));
  if (context.options["dry-run"] === true) {
    printWrites(context, writes);
    return 0;
  }
  await applyWrites(deps.runner, root, database, writes, (write) => {
    if (!json) {
      deps.stdout(`${describeWrite(write)}\n`);
    }
  });
  if (json) {
    deps.stdout(`${JSON.stringify(writes)}\n`);
  } else if (writes.length === 0) {
    deps.stdout("no writes\n");
  }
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
