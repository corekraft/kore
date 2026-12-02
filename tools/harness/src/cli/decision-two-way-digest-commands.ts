// `decision two-way-digest --since <date> [--json]` (plan 18, #2261): the two-way digest of one window,
// read-only. The ledger holds the defaults and their overturns; GitHub holds the merged pull requests,
// their reviews and comments, and the commits on main that revert them. It writes nothing. The reads
// and the window's digest live in decision-two-way-digest-reads.ts, which the decision inbox reads through too.
import { ghJson } from "../ledger/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { twoWayDigestHelp } from "./decision-two-way-digest-help.js";
import {
  digestOfWindow,
  obj,
  readWindow,
  text,
} from "./decision-two-way-digest-reads.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

const FAILED = 1;
const USAGE = 2;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** What a listing at the limit tells this command's user: this command takes a --since, so a later one reads less. */
const LATER_SINCE = "Pass a later --since.";

/** Prints an expected failure as the command's message, plus a JSON object first under --json. */
function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

/** A YYYY-MM-DD that names a real day: 2026-02-30 does not. */
function isRealDay(value: string): boolean {
  if (!DAY.test(value)) {
    return false;
  }
  const at = Date.parse(`${value}T00:00:00Z`);
  return (
    Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value
  );
}

const twoWayDigest: Command = {
  summary:
    "list the two-way decisions that defaulted and the pull requests merged without the owner's approval since a day, read-only",
  options: { since: "string" },
  help: twoWayDigestHelp,
  async run(context) {
    const { deps, json, options } = context;
    const since = options["since"];
    if (typeof since !== "string" || !isRealDay(since)) {
      return fail(
        context,
        `decision two-way-digest needs --since <date>: a real day as YYYY-MM-DD, such as 2026-11-22. Rerun with one, for example \`harness decision two-way-digest --since 2026-11-22\`.`,
        USAGE,
      );
    }
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, FAILED);
    }
    const view = await ghJson(deps.runner, "repo view", [
      "repo",
      "view",
      "--json",
      "nameWithOwner",
    ]);
    if (typeof view === "string") {
      return fail(context, view, FAILED);
    }
    const repo = text(obj(view)["nameWithOwner"]);
    const owner = await ownerLogin(context, repo);
    if (typeof owner !== "string") {
      return fail(context, owner.error, FAILED);
    }
    const read = await readWindow(
      context,
      opened.ledger,
      repo,
      since,
      LATER_SINCE,
    );
    if (typeof read === "string") {
      return fail(context, read, FAILED);
    }
    const digest = await digestOfWindow(context, {
      since,
      owner,
      repo,
      read,
    });
    if (typeof digest === "string") {
      return fail(context, digest, FAILED);
    }
    deps.stdout(
      json ? `${JSON.stringify(digest.model)}\n` : `${digest.text}\n`,
    );
    return 0;
  },
};

/** The two-way digest command, merged into the owner-facing decision group. */
export const twoWayDigestCommands: Record<string, Command> = {
  "two-way-digest": twoWayDigest,
};
