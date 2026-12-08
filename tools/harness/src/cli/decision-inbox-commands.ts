import {
  heldLines,
  ledgerPageRecord,
  reportIncompleteBriefs,
  reportPageChecks,
  runDecisionInbox,
  type InboxOutcome,
} from "../decision/index.js";
import { ghJson, type Ledger } from "../ledger/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { inboxFlags, type InboxFlags } from "./decision-inbox-flags.js";
import { decisionInboxHelp } from "./decision-inbox-help.js";
import { readDigestSource } from "./decision-two-way-digest-reads.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

type PagelessRead = Awaited<ReturnType<InboxFlags["pageless"]>>;
type PagelessItem = Extract<PagelessRead, { items: unknown }>["items"][number];

type InboxRunOf = Extract<InboxOutcome, { ok: true }>["run"];

const FAILED = 1;
const INBOX_COMMAND = "decision inbox";
const WRITTEN =
  "Wrote the decision inbox and the two-way digest into the owner-items issue.\n";
const DRY_RUN = "Dry run: nothing written.\n";
const LIMIT_HINT =
  "The decision inbox cannot shorten its window, so it writes nothing. The window starts at the earlier of the day of the owner's latest untagged comment on #1923 and seven days back, so posting an untagged comment there brings the start to at most seven days back, which can shorten a window an older comment stretched. Read a later window with `harness decision two-way-digest --since <day>`, which prints it without touching #1923.";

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

function nameWithOwnerOf(view: unknown): string {
  if (typeof view !== "object" || view === null || !("nameWithOwner" in view)) {
    return "";
  }
  return typeof view.nameWithOwner === "string" ? view.nameWithOwner : "";
}

function listedItemOf({ number, label, incomplete }: PagelessItem): string {
  const marks = [
    ...(label === undefined ? [] : [label]),
    ...(incomplete === true ? ["incomplete"] : []),
  ];
  return marks.length === 0 ? `#${number}` : `#${number} (${marks.join(", ")})`;
}

function listedLineOf(pageless: PagelessRead): string {
  if ("error" in pageless || pageless.items.length === 0) {
    return "";
  }
  const list = pageless.items.map(listedItemOf).join(", ");
  return `Items with no current decision page: ${list}. A researcher completes each incomplete brief first; the decision-page role writes the page for each other item.\n`;
}

function warnUnlisted(
  { deps }: CommandContext,
  pageless: PagelessRead,
  checks: NonNullable<InboxRunOf["checks"]>,
): void {
  if ("error" in pageless) {
    deps.stderr(
      `The items with no current decision page could not be listed: ${pageless.error}\n`,
    );
    return;
  }
  const warned = new Set(checks.map(({ issue }) => issue));
  for (const { number, cause } of pageless.unknown) {
    if (!warned.has(number)) {
      deps.stderr(
        `The decision page of #${number} cannot be read, so #${number} is not in the list of items with no current decision page: ${cause.replace(/\.$/, "")}. Fix that read, then rerun harness decision inbox.\n`,
      );
    }
  }
}

async function printOutcome(
  context: CommandContext,
  dryRun: boolean,
  recheckOn: boolean,
  outcome: InboxOutcome,
  pagelessOf: InboxFlags["pageless"],
): Promise<number> {
  if (!outcome.ok) {
    return fail(context, outcome.error, FAILED);
  }
  const { deps, json } = context;
  const { run } = outcome;
  const checks = run.checks ?? [];
  const pageless = await pagelessOf({
    checks,
    withheld: run.withheld ?? [],
    incomplete: run.incomplete ?? [],
  });
  warnUnlisted(context, pageless, checks);
  if (json) {
    const object = {
      dryRun,
      written: run.written,
      since: run.since,
      inbox: run.inbox,
      digest: run.digest.model,
      withoutPage: "error" in pageless ? null : pageless.items,
      unknownPage: "error" in pageless ? null : pageless.unknown,
    };
    deps.stdout(
      `${JSON.stringify(recheckOn ? { ...object, held: run.held } : object)}\n`,
    );
    return 0;
  }
  const status = run.written ? WRITTEN : DRY_RUN;
  deps.stdout(
    `${run.inbox}\n${heldLines(run.held)}${run.digest.text}\n${listedLineOf(pageless)}${status}`,
  );
  return 0;
}

interface PageWarnings {
  readonly ledger: Ledger;
  readonly dryRun: boolean;
  readonly outcome: InboxOutcome;
}

async function warnPages(
  { deps }: CommandContext,
  { ledger, dryRun, outcome }: PageWarnings,
): Promise<void> {
  if (!outcome.ok || outcome.run.checks === undefined) {
    return;
  }
  const ports = {
    stderr: (text: string) => deps.stderr(text),
    ...(dryRun
      ? {}
      : { record: ledgerPageRecord(ledger, deps.clock.now().toISOString()) }),
  };
  await reportPageChecks(ports, INBOX_COMMAND, outcome.run.checks);
  await reportIncompleteBriefs(
    ports,
    INBOX_COMMAND,
    outcome.run.wouldWithhold ?? [],
  );
}

function advisorFlagsOf(
  flags: InboxFlags,
): Pick<InboxFlags, "noDefaultAdvisorOn" | "doubtToAdvisorOn" | "moneyOnlyOn"> {
  return {
    ...(flags.noDefaultAdvisorOn ? { noDefaultAdvisorOn: true } : {}),
    ...(flags.doubtToAdvisorOn ? { doubtToAdvisorOn: true } : {}),
    ...(flags.moneyOnlyOn ? { moneyOnlyOn: true } : {}),
  };
}

const decisionInbox: Command = {
  summary:
    "write the open owner decisions and the two-way digest into the owner-items issue (#1923) in one block write, posting no comment; --dry-run renders and prints without writing",
  options: { "dry-run": "boolean" },
  help: decisionInboxHelp,
  async run(context) {
    const { deps, options } = context;
    const dryRun = options["dry-run"] === true;
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, FAILED);
    }
    const ledger = opened.ledger;
    const view = await ghJson(deps.runner, "repo view", [
      "repo",
      "view",
      "--json",
      "nameWithOwner",
    ]);
    if (typeof view === "string") {
      return fail(context, view, FAILED);
    }
    const repo = nameWithOwnerOf(view);
    if (repo === "") {
      return fail(
        context,
        "gh repo view printed no nameWithOwner for this checkout, so the decision inbox cannot name its repository. Check gh auth status and the checkout's remote, then rerun.",
        FAILED,
      );
    }
    const owner = await ownerLogin(context, repo);
    if (typeof owner !== "string") {
      return fail(context, owner.error, FAILED);
    }
    const root = await deps.root();
    const flags = await inboxFlags(context, { repo, root }, ledger);
    if (typeof flags === "string") {
      return fail(context, flags, FAILED);
    }
    const {
      twoWayOn,
      charterOn,
      unreadableOn,
      recheckOn,
      counterOn,
      carriedOf,
      authored,
      pageState,
      pageGateOn,
    } = flags;
    const outcome = await runDecisionInbox(deps.runner, {
      repo,
      cwd: root,
      owner,
      now: deps.clock.now().toISOString(),
      ...(pageState === undefined ? {} : { pageState }),
      ...(pageGateOn === true ? { pageGateOn: true } : {}),
      twoWayOn,
      ...(charterOn ? { charterOn } : {}),
      ...(unreadableOn ? { unreadableOn } : {}),
      ...advisorFlagsOf(flags),
      recheckOn,
      counterOn,
      dryRun,
      ...(carriedOf && { carriedOf }),
      ...(authored === undefined ? {} : { authored }),
      readDigest: (since) =>
        readDigestSource(context, ledger, repo, since, LIMIT_HINT),
    });
    await warnPages(context, { ledger, dryRun, outcome });
    return printOutcome(context, dryRun, recheckOn, outcome, flags.pageless);
  },
};

export const decisionInboxCommands: Record<string, Command> = {
  inbox: decisionInbox,
};
