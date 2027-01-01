import {
  LOCAL_ENVIRONMENT,
  liveRunFlags,
  progressOf,
  readManifest,
  readOverlay,
  recordedProofs,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import { Ledger, DEFAULT_LEDGER } from "../ledger/index.js";
import {
  LoopLanding,
  LoopProofLedger,
  LoopProofs,
  loopProofsOn,
  type TickCli,
} from "../orchestrator/index.js";
import type { CliDeps } from "../runtime/index.js";
import { provenanceOn } from "./outcome-provenance.js";

type Deps = Pick<CliDeps, "fs" | "clock" | "ids" | "runner" | "env">;

type Cli = Pick<
  TickCli,
  "loopProofPanes" | "livePanes" | "spawn" | "close" | "loopProofReport"
>;

async function waitingFlags(deps: Deps, root: string) {
  const overlay = await readOverlay(deps.fs, root, LOCAL_ENVIRONMENT);
  const production = overlay.production === true;
  const report = progressOf({
    environment: LOCAL_ENVIRONMENT,
    path: overlay.path,
    production,
    manifest: await readManifest(deps.fs, root),
    features: overlay.features,
    proofs: await recordedProofs(
      new IdeaRepository(deps.fs, deps.clock, root),
      LOCAL_ENVIRONMENT,
      undefined,
      production,
    ),
    measures: () => false,
  });
  const ran = await liveRunFlags(
    new IdeaRepository(deps.fs, deps.clock, root),
    LOCAL_ENVIRONMENT,
  );
  const flags = [...report.environmentFlags, ...report.features]
    .filter(
      (row) =>
        !row.on &&
        row.proof !== "live-run" &&
        !ran.has(row.flag) &&
        row.waitsOn.length === 0,
    )
    .map((row) => row.flag);
  return { production, flags };
}

export async function loopProofsFor(
  deps: Deps,
  root: string,
  main: string,
  cli: Cli,
): Promise<LoopProofs | undefined> {
  if (!(await loopProofsOn(deps.fs, root))) {
    return undefined;
  }
  const marks = new LoopProofLedger(
    new Ledger(deps.fs, deps.clock, deps.ids, `${main}/${DEFAULT_LEDGER}`),
    () => deps.clock.now().toISOString(),
  );
  const landing = new LoopLanding(
    deps.runner,
    main,
    Object.fromEntries(
      Object.entries(deps.env).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    ),
  );
  return new LoopProofs({
    waiting: () => waitingFlags(deps, root),
    panes: () => cli.loopProofPanes(),
    ticketPanes: () => cli.livePanes(),
    spawn: (launch) => cli.spawn(launch),
    close: (name) => cli.close(name),
    provenance: () => provenanceOn(deps.fs, root),
    today: () =>
      deps.clock.now().toISOString().slice(0, 10).replaceAll("-", ""),
    runs: () => marks.runs(),
    pending: () => landing.pending(),
    marked: (mark, flag, day) => marks.marked(mark, flag, day),
    mark: (mark, flag, day) => marks.mark(mark, flag, day),
    reportOf: (name) => cli.loopProofReport(name),
    land: (request) => landing.land(request),
    fileFailure: (flag, cause, run) => landing.fileFailure(flag, cause, run),
  });
}
