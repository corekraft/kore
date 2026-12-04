import {
  LiveProofs,
  liveProofsOn,
  type TickCli,
} from "../orchestrator/index.js";
import type { CliDeps } from "../runtime/index.js";
import { provenanceOn } from "./outcome-provenance.js";

export async function liveProofsFor(
  deps: Pick<CliDeps, "fs">,
  root: string,
  cli: Pick<TickCli, "livePanes" | "loopProofPanes" | "spawn" | "close">,
): Promise<LiveProofs | undefined> {
  if (!(await liveProofsOn(deps.fs, root))) {
    return undefined;
  }
  return new LiveProofs({
    panes: () => cli.livePanes(),
    spawn: (launch) => cli.spawn(launch),
    close: (name) => cli.close(name),
    provenance: () => provenanceOn(deps.fs, root),
    loopPanes: () => cli.loopProofPanes(),
  });
}
