import type { CliDeps } from "../runtime/index.js";
import { mainRoot } from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import { SessionRegistry } from "./registry.js";
import { judgeKoreSetup } from "./judge-kore-setup.js";
import { isSessionClosed } from "./session-closed.js";
import { sessionStuckStartFreesFor } from "./stuck-start-flag.js";
import { place, removeHint, type Worktree } from "./worktree.js";

export interface Reserved {
  registry: SessionRegistry;
  cwd: string;
  main: string;
  worktree?: Worktree;
}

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

export async function reserve(
  deps: CliDeps,
  options: Record<string, string | boolean>,
  name: string,
  role?: string,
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
  const setup = await judgeKoreSetup(deps, role, placed.cwd);
  if (setup !== undefined) {
    const hint =
      placed.worktree === undefined ? "" : ` ${removeHint(placed.worktree)}`;
    return { error: `${setup}${hint}` };
  }
  return {
    registry,
    cwd: placed.cwd,
    main,
    ...(placed.worktree === undefined ? {} : { worktree: placed.worktree }),
  };
}
