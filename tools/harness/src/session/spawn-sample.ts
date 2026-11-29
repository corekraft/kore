import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { liveSessionCount } from "./live-sessions.js";
import { platformUp } from "./platform-up.js";

/**
 * Appends one host-sample event for a spawned session: the host's load, memory
 * and swap, how many hc agent terminals are live, and whether the local platform
 * is up. A load the host cannot give is left out of the event, and a count hc
 * cannot give writes no event; each is named, with hc's cause for the count, in
 * a warning on stderr, never guessed. A failure never fails the spawn.
 */
export async function recordHostSample(
  deps: CliDeps,
  terminals: Pick<Terminals, "list">,
  spawned: { name: string; terminal: string },
): Promise<void> {
  try {
    const main = await mainRoot(deps);
    if (main === undefined || deps.hostLoad === undefined) {
      return;
    }
    const sample = await deps.hostLoad.sample(deps.runner);
    const hasLoad = Number.isFinite(sample.load);
    if (!hasLoad) {
      deps.stderr(
        `Warning: the host load average cannot be read, so the host-sample for ${spawned.name} records no load. The session has started; check that the host's load reader (/proc/loadavg on Linux, sysctl vm.loadavg on macOS) is readable, then the next spawn records the load.\n`,
      );
    }
    const sessions = await liveSessionCount(terminals);
    if (typeof sessions !== "number") {
      deps.stderr(
        `Warning: hc cannot count the live sessions (${sessions.error}), so no host-sample is recorded for ${spawned.name}. The session has started; check that hc is running (hc ls), then the next spawn records one.\n`,
      );
      return;
    }
    const written = await new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    ).record({
      source: "terminal",
      kind: "host-sample",
      occurredAt: deps.clock.now().toISOString(),
      pane: spawned.terminal,
      agent: spawned.name,
      ...(hasLoad ? { load: sample.load } : {}),
      ...(sample.memory === undefined ? {} : { memory: sample.memory }),
      ...(sample.swap === undefined ? {} : { swap: sample.swap }),
      sessions,
      platform: await platformUp(deps.fs, main),
    });
    if (!written.ok) {
      deps.stderr(
        `Warning: the ledger rejected the host-sample for ${spawned.name} at field "${written.field}": ${written.message}. The session has started and no host-sample is recorded for this spawn; fix the field in the host sample reader or the ledger schema, then the next spawn records one.\n`,
      );
    }
  } catch (error) {
    // The session has already started, and the issue requires a failed sample
    // to leave the spawn standing, so this is the one boundary that does not
    // rethrow. It names the cause so the failure is still actionable.
    const cause = error instanceof Error ? error.message : String(error);
    deps.stderr(
      `Warning: the host-sample for ${spawned.name} could not be recorded: ${cause}. The session has started; a later spawn records its own sample once the cause is fixed.\n`,
    );
  }
}
