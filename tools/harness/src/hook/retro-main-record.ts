import { environments, readOverlay } from "../flag/index.js";
import type { Ledger } from "../ledger/index.js";
import {
  CommandError,
  type CliDeps,
  type Clock,
  type FileSystem,
} from "../runtime/index.js";
import { mainLedger } from "./retro-ledger.js";
import { windowStart } from "./retro-marker.js";
import type { MainSessionReport } from "./retro-main-tally.js";

export const MAIN_SESSION_FLAG = "main-session-figures";

const ENVIRONMENT = "local";

export interface MainSessionRecordPorts {
  ledger: Pick<Ledger, "record">;
  clock: Pick<Clock, "now">;
  fs: FileSystem;
  root: string;
}

export interface MainSessionScan {
  start: number;
  end: number;
  figures: MainSessionReport;
}

async function flagOn(fs: FileSystem, root: string): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[MAIN_SESSION_FLAG] === true;
}

export async function recordScanFigures(
  deps: CliDeps,
  root: string,
  since: string | undefined,
  figures: MainSessionReport,
): Promise<boolean> {
  const ledger = await mainLedger(deps);
  if (ledger === undefined) {
    return false;
  }
  return recordMainSession(
    { ledger, clock: deps.clock, fs: deps.fs, root },
    { start: windowStart(since), end: deps.clock.now().getTime(), figures },
  );
}

export async function recordMainSession(
  ports: MainSessionRecordPorts,
  scan: MainSessionScan,
): Promise<boolean> {
  if (!(await flagOn(ports.fs, ports.root))) {
    return false;
  }
  const { figures } = scan;
  const written = await ports.ledger.record({
    source: "claude",
    kind: "retro.main-session",
    occurredAt: ports.clock.now().toISOString(),
    windowStart: new Date(scan.start).toISOString(),
    windowEnd: new Date(scan.end).toISOString(),
    pollMinutes: figures.pollMinutes,
    paneReads: figures.paneReads,
    signedSends: figures.signedSends,
    rawSends: figures.rawSends,
  });
  if (!written.ok) {
    throw new CommandError(
      `The retro.main-session event was rejected: ${written.message} Fix the ledger, then rerun \`harness hook retro-scan\`.`,
    );
  }
  return true;
}
