import type { PaneEnds } from "../orchestrator/index.js";
import type { CliDeps } from "../runtime/index.js";
import { SessionRegistry, terminalsFor } from "../session/index.js";

export async function paneEndsFor(deps: CliDeps): Promise<PaneEnds> {
  return {
    registry: await SessionRegistry.open(deps),
    terminals: terminalsFor(deps),
    stderr: (text) => deps.stderr(text),
    clock: deps.clock,
  };
}
