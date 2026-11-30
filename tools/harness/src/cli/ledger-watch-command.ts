import {
  followTerminals,
  type FollowEnd,
  type Ledger,
} from "../ledger/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { terminalsFor } from "../session/index.js";
import * as help from "./ledger-help.js";

/** Opens the shared ledger, or says why it cannot; the ledger commands pass theirs in. */
export type OpenLedger = (
  context: CommandContext,
) => Promise<{ ledger: Ledger } | { error: string }>;

/** Refuses with the message: a JSON error with --json, else the message alone. Exit 1. */
function refuse(
  context: CommandContext,
  message: string,
  field: string,
): number {
  const { deps, json } = context;
  deps.stderr(
    json ? `${JSON.stringify({ error: message, field })}\n` : `${message}\n`,
  );
  return 1;
}

/** The session that owns the watch: the parent of the watch's own terminal. Undefined outside an hc terminal, or when it has no parent. */
async function ownerOf(terminals: Terminals): Promise<string | undefined> {
  const self = terminals.self();
  if (self === undefined) {
    return undefined;
  }
  const found = await terminals.get(self);
  return "error" in found ? undefined : found.parent;
}

/**
 * Types one line into the owner's terminal, through hc send, saying why the watch stopped. A report the owner's
 * terminal does not take is named on the watch's own log, so it is not lost silently.
 */
async function reportToOwner(
  terminals: Terminals,
  log: (message: string) => void,
  reason: string,
): Promise<void> {
  const owner = await ownerOf(terminals);
  if (owner === undefined) {
    return;
  }
  const oneLine = reason.replace(/\s*\n\s*/g, " ");
  const sent = await terminals.send(
    owner,
    `ledger watch stopped: ${oneLine}; start it again with harness ledger watch`,
  );
  if ("error" in sent) {
    log(
      `could not tell ${owner} that the ledger watch stopped: ${sent.error.message}`,
    );
  }
}

/** The message of an error that stopped the follow, or the error's text when it is not an Error. */
function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * `harness ledger watch` (plan 16, Step 4 (e)): follows hc's terminals and records each session's reading as it
 * changes. It exits 0 when hc's stream ends cleanly, and 1 with the failure on stderr otherwise. Whenever it
 * stops, it tells the session that owns it why, through hc send to that session's terminal.
 */
export function watchCommand(open: OpenLedger): Command {
  return {
    summary:
      "follow hc's terminals and append each session's status to the ledger as it changes, until hc's events stop",
    options: { ledger: "string" },
    help: help.watchHelp,
    async run(context) {
      const opened = await open(context);
      if ("error" in opened) {
        return refuse(context, opened.error, "ledger");
      }
      const { deps } = context;
      const terminals = terminalsFor(deps);
      const log = (message: string) => deps.stderr(`${message}\n`);
      let ended: FollowEnd;
      try {
        ended = await followTerminals({
          ledger: opened.ledger,
          terminals,
          clock: deps.clock,
          log,
        });
      } catch (error) {
        await reportToOwner(terminals, log, reasonOf(error));
        throw error;
      }
      if (!ended.ok) {
        await reportToOwner(terminals, log, ended.message);
        return refuse(context, ended.message, "terminals");
      }
      await reportToOwner(terminals, log, "hc's event stream ended cleanly");
      deps.stdout(
        "hc events ended: the ledger watch stopped; start it again to resume\n",
      );
      return 0;
    },
  };
}
