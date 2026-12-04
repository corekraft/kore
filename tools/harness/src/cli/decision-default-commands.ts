import {
  decisionBriefDedupeOn,
  decisionDefaultOn,
  decisionTwoWayCheckOn,
  defaultDecisions,
  type AuditFlag,
  type DefaultResult,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Command, CommandContext, FileSystem } from "../runtime/index.js";
import { decisionDefaultHelp } from "./decision-default-help.js";
import { dryRunnerOf, ledgerPortOf } from "./decision-default-ports.js";
import {
  readDueDecisions,
  repoOf,
  type SkippedDecision,
} from "./decision-default-reads.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

const FAILED = 1;
const DRY_RUN = "Dry run: nothing written.\n";
const NONE = "No open shape:decision issue has a readable brief to default.\n";
const AUDIT_REASON: Record<AuditFlag, string> = {
  "decision-default-on-silence":
    "decision-default-on-silence is off, so this run only audits: it posts and records what it would default, and closes and relabels nothing.",
  "decision-two-way-check":
    "decision-default-on-silence is on, but decision-two-way-check is off, so this run only audits (fail closed): it posts and records what it would default, and closes and relabels nothing.",
};

interface Flags {
  readonly defaultOn: boolean;
  readonly twoWayOn: boolean;
  readonly dedupeOn: boolean;
}

function modeOf({
  defaultOn,
  twoWayOn,
}: Flags):
  | { readonly acting: true }
  | { readonly acting: false; readonly off: AuditFlag } {
  if (defaultOn && twoWayOn) {
    return { acting: true };
  }
  return {
    acting: false,
    off: defaultOn ? "decision-two-way-check" : "decision-default-on-silence",
  };
}

function fail(
  { json, deps }: CommandContext,
  message: string,
  code: number,
): number {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

function lineOf({ issue, action, reasons }: DefaultResult): string {
  return reasons.length === 0
    ? `#${issue} ${action}\n`
    : `#${issue} ${action}: ${reasons.join("; ")}\n`;
}

function printRun(
  context: CommandContext,
  dryRun: boolean,
  reason: string | undefined,
  results: readonly DefaultResult[],
  skipped: readonly SkippedDecision[],
): void {
  const { deps, json } = context;
  if (json) {
    deps.stdout(
      `${JSON.stringify({ dryRun, mode: reason === undefined ? "act" : "audit", reason: reason ?? null, decisions: results, skipped })}\n`,
    );
    return;
  }
  if (reason !== undefined) {
    deps.stdout(`${reason}\n`);
  }
  for (const skip of skipped) {
    deps.stdout(`Skipped #${skip.issue}: ${skip.reason}\n`);
  }
  for (const result of results) {
    deps.stdout(lineOf(result));
    if (result.error !== undefined) {
      deps.stderr(`${result.error}\n`);
    }
  }
  if (results.length === 0 && skipped.length === 0) {
    deps.stdout(NONE);
  }
  if (dryRun) {
    deps.stdout(DRY_RUN);
  }
}

async function flagsOf(
  fs: FileSystem,
  root: string,
): Promise<Flags | { readonly error: string }> {
  try {
    return {
      defaultOn: await decisionDefaultOn(fs, root),
      twoWayOn: await decisionTwoWayCheckOn(fs, root),
      dedupeOn: await decisionBriefDedupeOn(fs, root),
    };
  } catch (error) {
    if (error instanceof FlagError) {
      return { error: error.message };
    }
    throw error;
  }
}

const decisionDefault: Command = {
  summary:
    "take the default on silence for each due two-way shape:decision issue: acts only when decision-default-on-silence and decision-two-way-check are both on, closing each with a sender-lined comment; otherwise it audits and says why; --dry-run decides and prints, writing nothing",
  options: { "dry-run": "boolean" },
  help: decisionDefaultHelp,
  async run(context) {
    const { deps, options } = context;
    const dryRun = options["dry-run"] === true;
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, FAILED);
    }
    const repo = await repoOf(context);
    if ("error" in repo) {
      return fail(context, repo.error, FAILED);
    }
    const owner = await ownerLogin(context, repo.value);
    if (typeof owner !== "string") {
      return fail(context, owner.error, FAILED);
    }
    const root = await deps.root();
    const flags = await flagsOf(deps.fs, root);
    if ("error" in flags) {
      return fail(context, flags.error, FAILED);
    }
    const mode = modeOf(flags);
    const read = await readDueDecisions(
      context,
      repo.value,
      owner,
      deps.clock.now().toISOString(),
      ...(flags.dedupeOn ? [opened.ledger] : []),
    );
    if ("error" in read) {
      return fail(context, read.error, FAILED);
    }
    const results = await defaultDecisions(
      {
        runner: dryRun ? dryRunnerOf(deps.runner) : deps.runner,
        target: { repo: repo.value, cwd: root },
        ledger: ledgerPortOf(opened.ledger, dryRun),
      },
      mode.acting
        ? { defaultOn: true, twoWayOn: flags.twoWayOn, env: deps.env }
        : {
            defaultOn: false,
            off: mode.off,
            twoWayOn: flags.twoWayOn,
            env: deps.env,
          },
      read.value.due,
    );
    printRun(
      context,
      dryRun,
      mode.acting ? undefined : AUDIT_REASON[mode.off],
      results,
      read.value.skipped,
    );
    return results.some((result) => result.error !== undefined) ? FAILED : 0;
  },
};

export const decisionDefaultCommands: Record<string, Command> = {
  default: decisionDefault,
};
