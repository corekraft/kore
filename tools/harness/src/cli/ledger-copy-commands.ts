import { copyStageLedger } from "../ledger/index.js";
import { FlagError, readOverlay } from "../flag/index.js";
import {
  CommandError,
  mainRoot,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { koreLedgerCopy } from "./ledger-copy-kore.js";

const FAILED = 1;
const ENVIRONMENT = "vps";
const NO_ROOT =
  "Cannot find the main checkout root for the stage ledger. Run inside the repository, or set KORE_ROOT to its root.";

const ledgerCopyHelp: CommandHelp = {
  purpose:
    "Copies the stage ledger to the backup target for the vps environment, through kore's backup ledger-copy. It names vps itself and never reads the local overlay. While the vps overlay's ledger-offsite-copy flag is off, or no backup.target is declared there, it prints the named skip and copies nothing: it reads neither the ledger nor the target. Only with ledger-offsite-copy on and a target declared does it read the ledger and hand its text to kore on stdin. Kore skips with a named message while the vps write credential document is absent. It warns on stderr when the newest verified copy was made more than 48 hours before the run.",
  when: "Run it by hand to copy the stage ledger to vps now, or to see the copy's state: while ledger-offsite-copy is off in vps, it prints the named skip.",
  whenNot:
    "To copy the ledger for another environment: this command names vps only. To turn ledger-offsite-copy on: harness flag activate, after its live-run outcome.",
  flags: {},
  examples: [
    {
      command: "harness ledger copy",
      shows:
        "the named skip line while ledger-offsite-copy is off in vps, or the line that the ledger was copied to vps",
    },
    {
      command: "harness ledger copy --json",
      shows:
        "one object with environment, status (copied or skipped) and, when skipped, the message",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the copy ran, or the named skip was printed",
    },
    {
      code: 1,
      meaning:
        "the vps overlay, the stage ledger, kore's build or kore's copy failed; nothing was copied, and the cause is named on stderr",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "only with ledger-offsite-copy on in vps and a backup target declared: kore backup ledger-copy writes an encrypted copy of the stage ledger to that target. Otherwise nothing is read or written.",
  },
  seeAlso: ["ledger list", "flag activate"],
};

function failure(context: CommandContext, message: string): number {
  const { deps, json } = context;
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return FAILED;
}

async function ledgerCopyRun(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const root = await mainRoot(deps);
  if (root === undefined) {
    return failure(context, NO_ROOT);
  }
  try {
    const overlay = await readOverlay(deps.fs, root, ENVIRONMENT);
    const outcome = await copyStageLedger(
      overlay,
      deps.fs,
      root,
      koreLedgerCopy(deps.runner, root, ENVIRONMENT),
    );
    if (json) {
      deps.stdout(
        `${JSON.stringify({ environment: ENVIRONMENT, ...outcome })}\n`,
      );
    } else if (outcome.status === "skipped") {
      deps.stdout(`stage ledger copy skipped: ${outcome.message}\n`);
    } else {
      deps.stdout(`stage ledger copied to ${ENVIRONMENT}\n`);
      if (outcome.warning !== undefined) {
        deps.stderr(`warning: ${outcome.warning}\n`);
      }
    }
    return 0;
  } catch (error) {
    if (error instanceof FlagError || error instanceof CommandError) {
      return failure(context, error.message);
    }
    throw error;
  }
}

export const ledgerCopyCommand: Command = {
  summary:
    "copy the stage ledger to the vps backup target, or print the named skip while ledger-offsite-copy is off in vps",
  help: ledgerCopyHelp,
  run: ledgerCopyRun,
};
