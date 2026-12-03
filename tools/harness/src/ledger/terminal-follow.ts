import type { Clock } from "../runtime/index.js";
import type {
  TerminalError,
  TerminalEvent,
  TerminalNotice,
  Terminals,
} from "../terminal/index.js";
import type { Ledger } from "./ledger.js";
import { reconcileTerminals } from "./terminal-reconcile.js";
import { lastReadings, planTerminals } from "./terminal-watch.js";

export type FollowEnd = { ok: true } | { ok: false; message: string };

function messageOf(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}

export async function followTerminals(deps: {
  ledger: Ledger;
  terminals: Terminals;
  clock: Clock;
  log: (message: string) => void;
}): Promise<FollowEnd> {
  const reconciled = await reconcileTerminals(deps);
  if (!reconciled.ok) {
    return { ok: false, message: reconciled.message };
  }
  let last = lastReadings(
    (await deps.ledger.list({ source: "terminal" })).events,
  );
  const stream = deps.terminals.events()[Symbol.asyncIterator]();
  try {
    for (;;) {
      const pulled = await pull(stream, deps.log);
      if ("ended" in pulled) {
        return { ok: true };
      }
      if ("failed" in pulled) {
        return { ok: false, message: pulled.failed };
      }
      const terminal = await deps.terminals.get(pulled.event.terminal);
      if ("error" in terminal) {
        if (terminal.error.kind === "not-found") {
          continue;
        }
        return { ok: false, message: messageOf(terminal) };
      }
      const planned = planTerminals(
        [terminal],
        last,
        deps.clock.now().toISOString(),
      );
      last = planned.last;
      for (const recorded of planned.events) {
        const stored = await deps.ledger.record(recorded);
        if (!stored.ok) {
          return { ok: false, message: stored.message };
        }
      }
    }
  } finally {
    await stream.return?.(undefined);
  }
}

async function pull(
  stream: AsyncIterator<TerminalEvent | TerminalNotice>,
  log: (message: string) => void,
): Promise<{ event: TerminalEvent } | { ended: true } | { failed: string }> {
  for (;;) {
    let step: IteratorResult<TerminalEvent | TerminalNotice>;
    try {
      step = await stream.next();
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }
      return { failed: error.message };
    }
    if (step.done === true) {
      return { ended: true };
    }
    if ("notice" in step.value) {
      log(
        `hc events printed a line that is not an event; skipped it: ${step.value.notice}`,
      );
      continue;
    }
    return { event: step.value };
  }
}
