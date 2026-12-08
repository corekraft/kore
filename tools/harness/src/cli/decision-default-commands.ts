import {
  decisionBriefDedupeOn,
  decisionDefaultOn,
  decisionTwoWayCheckOn,
  defaultDecisions,
  type AuditFlag,
  type DefaultResult,
  type DueDecision,
  decisionCharterMatcherOn,
  decisionDefaultMoneyScreenOn,
  decisionDoubtToAdvisorOn,
  decisionKeepMoneyOnlyOn,
  decisionNoDefaultAdvisorOn,
  decisionUnreadableVerdictOn,
  markerAuthorsOn,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { decisionDefaultHelp } from "./decision-default-help.js";
import {
  dryRunnerOf,
  ledgerPortOf,
  reportDefaultPages,
  START_ADVISORS,
  startAdvisors,
} from "./decision-default-ports.js";
import {
  readDueDecisions,
  readOwnerStop,
  repoOf,
  type SkippedDecision,
} from "./decision-default-reads.js";
import { openLedger } from "./ledger-commands.js";
import { markerTrustOf, ownerLogin } from "./poll-helpers.js";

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
  readonly charterOn: boolean;
  readonly unreadableOn?: boolean;
  readonly noDefaultAdvisorOn?: boolean;
  readonly doubtOn?: boolean;
  readonly moneyScreenOn?: boolean;
  readonly moneyOnlyOn?: boolean;
  readonly dedupeOn: boolean;
  readonly trust?: { readonly owner: string };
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

function routeFlagsOf(flags: Flags): {
  readonly noDefaultAdvisorOn?: true;
  readonly doubtOn?: true;
  readonly moneyScreenOn?: true;
  readonly moneyOnlyOn?: true;
} {
  return {
    ...(flags.noDefaultAdvisorOn === true ? { noDefaultAdvisorOn: true } : {}),
    ...(flags.doubtOn === true ? { doubtOn: true } : {}),
    ...(flags.moneyScreenOn === true ? { moneyScreenOn: true } : {}),
    ...(flags.moneyOnlyOn === true ? { moneyOnlyOn: true } : {}),
  };
}

async function flagsOf(
  context: CommandContext,
  root: string,
): Promise<Flags | { readonly error: string }> {
  const { fs } = context.deps;
  try {
    const trust = await markerTrustOf(
      context,
      (await markerAuthorsOn(fs, root)) === true,
    );
    if ("error" in trust) {
      return trust;
    }
    return {
      defaultOn: await decisionDefaultOn(fs, root),
      twoWayOn: await decisionTwoWayCheckOn(fs, root),
      charterOn: await decisionCharterMatcherOn(fs, root),
      ...((await decisionUnreadableVerdictOn(fs, root))
        ? { unreadableOn: true }
        : {}),
      ...((await decisionNoDefaultAdvisorOn(fs, root))
        ? { noDefaultAdvisorOn: true }
        : {}),
      ...((await decisionDoubtToAdvisorOn(fs, root)) ? { doubtOn: true } : {}),
      ...((await decisionDefaultMoneyScreenOn(fs, root))
        ? { moneyScreenOn: true }
        : {}),
      ...((await decisionKeepMoneyOnlyOn(fs, root))
        ? { moneyOnlyOn: true }
        : {}),
      dedupeOn: await decisionBriefDedupeOn(fs, root),
      ...(trust.value === undefined ? {} : { trust: trust.value }),
    };
  } catch (error) {
    if (error instanceof FlagError) {
      return { error: error.message };
    }
    throw error;
  }
}

function printHeld(
  { deps, json }: CommandContext,
  dryRun: boolean,
  reason: string,
): void {
  deps.stdout(
    json
      ? `${JSON.stringify({ dryRun, mode: "held", reason, decisions: [], skipped: [] })}\n`
      : `Held: no decision takes its default. ${reason}\n`,
  );
}

async function stoppedExit(
  context: CommandContext,
  dryRun: boolean,
  { repo, owner }: { repo: string; owner: string },
): Promise<number | undefined> {
  const stop = await readOwnerStop(context, repo, owner);
  if ("error" in stop) {
    return fail(context, stop.error, FAILED);
  }
  if (!stop.stopped) {
    return undefined;
  }
  printHeld(context, dryRun, stop.reason);
  return 0;
}

async function targetOf(
  context: CommandContext,
): Promise<{ repo: string; owner: string } | { error: string }> {
  const repo = await repoOf(context);
  if ("error" in repo) {
    return repo;
  }
  const owner = await ownerLogin(context, repo.value);
  return typeof owner === "string" ? { repo: repo.value, owner } : owner;
}

async function finish(
  context: CommandContext,
  repo: string,
  acting: boolean,
  due: readonly DueDecision[],
  results: readonly DefaultResult[],
): Promise<number> {
  const { options } = context;
  const wanted =
    options[START_ADVISORS] === true && options["dry-run"] !== true && acting;
  const started = !wanted || (await startAdvisors(context, repo, due, results));
  return started && results.every((result) => result.error === undefined)
    ? 0
    : FAILED;
}

const decisionDefault: Command = {
  summary:
    "take the default on silence for each due two-way shape:decision issue: acts only when decision-default-on-silence and decision-two-way-check are both on, closing each with a sender-lined comment; otherwise it audits and says why; --dry-run decides and prints, writing nothing; with loop-owner-stop on, a standing owner hold all makes it decide and write nothing",
  options: { "dry-run": "boolean", [START_ADVISORS]: "boolean" },
  help: decisionDefaultHelp,
  async run(context) {
    const { deps, options } = context;
    const dryRun = options["dry-run"] === true;
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, FAILED);
    }
    const target = await targetOf(context);
    if ("error" in target) {
      return fail(context, target.error, FAILED);
    }
    const { repo, owner } = target;
    const root = await deps.root();
    const flags = await flagsOf(context, root);
    if ("error" in flags) {
      return fail(context, flags.error, FAILED);
    }
    const stopped = await stoppedExit(context, dryRun, {
      repo,
      owner,
    });
    if (stopped !== undefined) {
      return stopped;
    }
    const mode = modeOf(flags);
    const read = await readDueDecisions(
      context,
      repo,
      owner,
      deps.clock.now().toISOString(),
      {
        chains: flags.dedupeOn ? opened.ledger : undefined,
        charterOn: flags.charterOn,
        ...(flags.unreadableOn ? { unreadableOn: true } : {}),
        ...(flags.trust === undefined ? {} : { trust: flags.trust }),
      },
    );
    if ("error" in read) {
      return fail(context, read.error, FAILED);
    }
    const results = await defaultDecisions(
      {
        runner: dryRun ? dryRunnerOf(deps.runner) : deps.runner,
        target: { repo, cwd: root },
        ledger: ledgerPortOf(opened.ledger, dryRun),
      },
      {
        ...(mode.acting
          ? { defaultOn: true, twoWayOn: flags.twoWayOn, env: deps.env }
          : {
              defaultOn: false,
              off: mode.off,
              twoWayOn: flags.twoWayOn,
              env: deps.env,
            }),
        ...routeFlagsOf(flags),
      },
      read.value.due,
    );
    await reportDefaultPages(context, dryRun, opened.ledger, repo, results);
    printRun(
      context,
      dryRun,
      mode.acting ? undefined : AUDIT_REASON[mode.off],
      results,
      read.value.skipped,
    );
    return finish(context, repo, mode.acting, read.value.due, results);
  },
};

export const decisionDefaultCommands: Record<string, Command> = {
  default: decisionDefault,
};
