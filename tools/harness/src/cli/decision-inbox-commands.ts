// `decision inbox [--dry-run] [--json]` (plan 18, #2262; ADR 0191): the decision inbox, run from the terminal. It
// writes the open owner decisions (the inbox block) and the two-way digest (the digest block) into the
// owner-items issue (#1923) in one block write. It posts no comment, so it sends no notification. --dry-run
// renders both and writes nothing. The run itself is decision/inbox.ts; this file reads what the run needs
// and prints what it returns.
import {
  decisionInboxCounterOn,
  decisionInboxRecheckOn,
  decisionTwoWayCheckOn,
  heldLines,
  runDecisionInbox,
  type InboxOutcome,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { ghJson } from "../ledger/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { decisionInboxHelp } from "./decision-inbox-help.js";
import { readDigestSource } from "./decision-two-way-digest-reads.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

const FAILED = 1;
const WRITTEN =
  "Wrote the decision inbox and the two-way digest into the owner-items issue.\n";
const DRY_RUN = "Dry run: nothing written.\n";
/**
 * What a listing at the limit tells the inbox's user: the inbox takes no --since, so it cannot shorten its window.
 * The window starts at the earlier of the day of the owner's latest untagged comment on #1923 and seven days back
 * (digestWindowStart), so an untagged comment there brings the start to at most seven days back: it can shorten a
 * window an older comment stretched.
 */
const LIMIT_HINT =
  "The decision inbox cannot shorten its window, so it writes nothing. The window starts at the earlier of the day of the owner's latest untagged comment on #1923 and seven days back, so posting an untagged comment there brings the start to at most seven days back, which can shorten a window an older comment stretched. Read a later window with `harness decision two-way-digest --since <day>`, which prints it without touching #1923.";

/** Prints a refusal as the command's message, plus a JSON object first under --json. */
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

/** The repository's owner/name as gh repo view prints it, or the empty text when it is not there. */
function nameWithOwnerOf(view: unknown): string {
  if (typeof view !== "object" || view === null || !("nameWithOwner" in view)) {
    return "";
  }
  return typeof view.nameWithOwner === "string" ? view.nameWithOwner : "";
}

/**
 * Prints what the run returned: one JSON object under --json, else the inbox, the digest and whether it was written.
 * The object carries held only while the re-check is on (#2232); with it off the object is main's, without the key.
 */
function printOutcome(
  context: CommandContext,
  dryRun: boolean,
  recheckOn: boolean,
  outcome: InboxOutcome,
): number {
  if (!outcome.ok) {
    return fail(context, outcome.error, FAILED);
  }
  const { deps, json } = context;
  const { run } = outcome;
  if (json) {
    const object = {
      dryRun,
      written: run.written,
      since: run.since,
      inbox: run.inbox,
      digest: run.digest.model,
    };
    deps.stdout(
      `${JSON.stringify(recheckOn ? { ...object, held: run.held } : object)}\n`,
    );
    return 0;
  }
  const status = run.written ? WRITTEN : DRY_RUN;
  deps.stdout(
    `${run.inbox}\n${heldLines(run.held)}${run.digest.text}\n${status}`,
  );
  return 0;
}

/** The three inbox flags from the local overlay, or the message of the flag error that says what to fix. */
async function inboxFlags(
  deps: CommandContext["deps"],
  root: string,
): Promise<
  | {
      readonly twoWayOn: boolean;
      readonly recheckOn: boolean;
      readonly counterOn: boolean;
    }
  | string
> {
  try {
    return {
      twoWayOn: await decisionTwoWayCheckOn(deps.fs, root),
      recheckOn: await decisionInboxRecheckOn(deps.fs, root),
      counterOn: await decisionInboxCounterOn(deps.fs, root),
    };
  } catch (error) {
    if (error instanceof FlagError) {
      return error.message;
    }
    throw error;
  }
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
    const flags = await inboxFlags(deps, root);
    if (typeof flags === "string") {
      return fail(context, flags, FAILED);
    }
    const { twoWayOn, recheckOn, counterOn } = flags;
    const outcome = await runDecisionInbox(deps.runner, {
      repo,
      cwd: root,
      owner,
      now: deps.clock.now().toISOString(),
      twoWayOn,
      recheckOn,
      counterOn,
      dryRun,
      readDigest: (since) =>
        readDigestSource(context, ledger, repo, since, LIMIT_HINT),
    });
    return printOutcome(context, dryRun, recheckOn, outcome);
  },
};

/** The decision inbox command, merged into the owner-facing decision group. */
export const decisionInboxCommands: Record<string, Command> = {
  inbox: decisionInbox,
};
