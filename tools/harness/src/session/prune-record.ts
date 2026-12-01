import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import type { PrunedWorktree } from "./close-worktree.js";

/**
 * Appends one worktree.pruned event, written from an hc terminal (source terminal), to the main checkout's ledger.
 * Returns why it was not recorded, or undefined once it is. Only a ledger or file error is expected; any other error is rethrown.
 */
export async function recordPrunedWorktree(
  deps: CliDeps,
  pruned: PrunedWorktree,
): Promise<string | undefined> {
  const main = await mainRoot(deps);
  if (main === undefined) {
    return "cannot find the main checkout to keep the ledger in";
  }
  try {
    const written = await new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    ).record({
      source: "terminal",
      kind: "worktree.pruned",
      occurredAt: deps.clock.now().toISOString(),
      ...pruned,
    });
    return written.ok ? undefined : written.message;
  } catch (error) {
    if (typeof (error as NodeJS.ErrnoException).code !== "string") {
      throw error;
    }
    return (error as Error).message;
  }
}
