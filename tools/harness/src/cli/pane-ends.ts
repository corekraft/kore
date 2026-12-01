import type { PaneEnds } from "../orchestrator/index.js";
import type { CliDeps } from "../runtime/index.js";
import { SessionRegistry, terminalsFor } from "../session/index.js";

/**
 * The pane ends of an orchestrator run on this machine: the main checkout's session registry, hc's terminals
 * over the caller's environment, the command's stderr, and its clock. A pane is ended only through these (#2787).
 */
export async function paneEndsFor(deps: CliDeps): Promise<PaneEnds> {
  return {
    registry: await SessionRegistry.open(deps),
    terminals: terminalsFor(deps),
    stderr: (text) => deps.stderr(text),
    clock: deps.clock,
  };
}
