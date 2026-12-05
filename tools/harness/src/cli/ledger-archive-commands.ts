import { FlagError } from "../flag/index.js";
import {
  ArchiveError,
  archiveTools,
  parseCutoff,
  restoreArchive,
  type ArchiveReport,
  type RestoreReport,
} from "../ledger/index.js";
import { nodeArchiveFiles } from "../runtime/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { LEDGER_ARCHIVE_FLAG } from "./ledger-archive-flag.js";
import type { Opened } from "./ledger-commands.js";
import * as help from "./ledger-archive-help.js";

const NO_DATE =
  "No cutoff date given. Give a date such as 2026-11-26; events older than that day (UTC) are archived.";

const REFUSED = `A real archive run is refused: the ${LEDGER_ARCHIVE_FLAG} flag is off. The owner turns it on with \`harness flag activate ${LEDGER_ARCHIVE_FLAG} --environment local\`, once a verification outcome is recorded for the flag or the owner waives it; then rerun. A dry run (--dry-run) and harness ledger restore work with the flag off.`;

type Open = (context: CommandContext) => Promise<Opened>;

export type ArchiveFlag = (context: CommandContext) => Promise<boolean>;

async function refusal(
  context: CommandContext,
  archiveOn: ArchiveFlag,
): Promise<string | undefined> {
  try {
    return (await archiveOn(context)) ? undefined : REFUSED;
  } catch (error) {
    if (error instanceof FlagError) {
      return error.message;
    }
    throw error;
  }
}

function reject(
  context: CommandContext,
  message: string,
  field: string,
  code: number,
): number {
  context.deps.stderr(
    context.json
      ? `${JSON.stringify({ error: message, field })}\n`
      : `${message}\n`,
  );
  return code;
}

function failure(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function archiveLine(report: ArchiveReport): string {
  return report.dryRun
    ? `dry run: would archive ${report.moved} tool event(s) older than ${report.cutoff}, ${report.movedBytes} bytes, into ${report.archive}; the ledger would go from ${report.ledgerBytesBefore} to ${report.ledgerBytes} bytes and the archive would be ${report.archiveBytes} bytes. Nothing was written.\n`
    : `archived ${report.moved} tool event(s) older than ${report.cutoff}, ${report.movedBytes} bytes, into ${report.archive}; the ledger went from ${report.ledgerBytesBefore} to ${report.ledgerBytes} bytes and the archive is ${report.archiveBytes} bytes. Restore them with: harness ledger restore\n`;
}

function restoreLine(report: RestoreReport): string {
  if (report.archive === undefined) {
    return "nothing is archived, so there is nothing to restore.\n";
  }
  return report.dryRun
    ? `dry run: would restore ${report.restored} archived event(s) from ${report.archive} into the ledger, which would go from ${report.ledgerBytesBefore} to ${report.ledgerBytes} bytes. Nothing was written.\n`
    : `restored ${report.restored} archived event(s) from ${report.archive} into the ledger, which is now ${report.ledgerBytes} bytes; the archive is kept beside it under a .restored-<time> name\n`;
}

function archiveCommand(open: Open, archiveOn: ArchiveFlag): Command {
  return {
    summary:
      "move tool events older than a cutoff date into a compressed archive beside the stage ledger; nothing is deleted",
    operand: "date",
    options: { ledger: "string", "dry-run": "boolean" },
    help: help.archiveHelp,
    async run(context) {
      const date = context.operand;
      if (date === undefined || date === "") {
        return reject(context, NO_DATE, "date", 2);
      }
      const cutoff = parseCutoff(date);
      if (!cutoff.ok) {
        return reject(context, cutoff.message, "date", 2);
      }
      const dryRun = context.options["dry-run"] === true;
      const refused = dryRun ? undefined : await refusal(context, archiveOn);
      if (refused !== undefined) {
        return reject(context, refused, "archive", 1);
      }
      const opened = await open(context);
      if ("error" in opened) {
        return reject(context, opened.error, "ledger", 1);
      }
      try {
        const report = await archiveTools(
          {
            fs: context.deps.fs,
            clock: context.deps.clock,
            files: nodeArchiveFiles,
          },
          opened.ledger.path,
          cutoff.date,
          { dryRun },
        );
        context.deps.stdout(
          context.json ? `${JSON.stringify(report)}\n` : archiveLine(report),
        );
        return 0;
      } catch (error) {
        if (!(error instanceof ArchiveError)) {
          throw error;
        }
        return reject(context, failure(error), "archive", 1);
      }
    },
  };
}

function restoreCommand(open: Open): Command {
  return {
    summary:
      "put every archived tool event back into the stage ledger, in its place; the archive is kept under a restored name",
    options: { ledger: "string", "dry-run": "boolean" },
    help: help.restoreHelp,
    async run(context) {
      const opened = await open(context);
      if ("error" in opened) {
        return reject(context, opened.error, "ledger", 1);
      }
      try {
        const report = await restoreArchive(
          {
            fs: context.deps.fs,
            clock: context.deps.clock,
            files: nodeArchiveFiles,
          },
          opened.ledger.path,
          { dryRun: context.options["dry-run"] === true },
        );
        context.deps.stdout(
          context.json ? `${JSON.stringify(report)}\n` : restoreLine(report),
        );
        return 0;
      } catch (error) {
        if (!(error instanceof ArchiveError)) {
          throw error;
        }
        return reject(context, failure(error), "restore", 1);
      }
    },
  };
}

export function archiveCommands(
  open: Open,
  archiveOn: ArchiveFlag,
): Record<string, Command> {
  return {
    archive: archiveCommand(open, archiveOn),
    restore: restoreCommand(open),
  };
}
