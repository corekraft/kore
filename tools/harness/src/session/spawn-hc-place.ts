import type { CliDeps } from "../runtime/index.js";
import { mainRoot } from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import { SessionRegistry } from "./registry.js";
import { isSessionClosed } from "./session-closed.js";
import { sessionStuckStartFreesFor } from "./stuck-start-flag.js";
import { place, type Worktree } from "./worktree.js";

/** What a session reserves before it starts: the registry that holds its record, the directory it runs in, and the main checkout. */
export interface Reserved {
  registry: SessionRegistry;
  cwd: string;
  main: string;
  worktree?: Worktree;
}

/**
 * A record that isSessionClosed reads as closed (its hc terminal finished or gone, or a starting record stuck past
 * STUCK_START_AGE_MS with no live labelled terminal, #2848) frees its name: it is written back with closedAt now, which
 * the registry's own check reads. This is the reserve call that writes closedAt. A live terminal, or any other lookup
 * error, leaves the record as it is.
 */
async function settleClosedTerminal(
  deps: CliDeps,
  registry: SessionRegistry,
  name: string,
  stuckStartFrees: boolean,
): Promise<void> {
  const record = await registry.read(name);
  if (record === undefined || record.closedAt !== undefined) {
    return;
  }
  if (
    await isSessionClosed(
      record,
      terminalsFor(deps),
      deps.clock,
      stuckStartFrees,
    )
  ) {
    await registry.write({
      ...record,
      closedAt: deps.clock.now().toISOString(),
    });
  }
}

/**
 * Reserves a session's name and place: refused while a record for the name is open, else the worktree (or the caller's
 * directory) and the main checkout. Nothing is started here, so a refusal leaves no terminal behind.
 */
export async function reserve(
  deps: CliDeps,
  options: Record<string, string | boolean>,
  name: string,
): Promise<Reserved | { error: string }> {
  const registry = await SessionRegistry.open(deps);
  await settleClosedTerminal(
    deps,
    registry,
    name,
    await sessionStuckStartFreesFor(deps),
  );
  const taken = await registry.unavailable(name);
  if (taken !== undefined) {
    return { error: taken };
  }
  const placed = await place(deps, options, name);
  if ("error" in placed) {
    return placed;
  }
  const main = await mainRoot(deps);
  if (main === undefined) {
    return {
      error:
        "Cannot find the main checkout to keep session state in. Run inside the repository or set KORE_ROOT to its root.",
    };
  }
  return {
    registry,
    cwd: placed.cwd,
    main,
    ...(placed.worktree === undefined ? {} : { worktree: placed.worktree }),
  };
}
